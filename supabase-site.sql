-- IARA: site institucional (link de download, versão do build e análise de visitas e cliques).
--
-- Rode DEPOIS do tools/nuvem/supabase.sql do jogo: as funções do admin daqui usam iara_admin_verificar e
-- iara_admin_bloqueio, e o ranking paginado usa iara_ranking, iara_regras_atual e iara_evento_atual de lá.
-- O arquivo é idempotente (pode rodar de novo quando mudar).
--
-- Segurança: as tabelas têm RLS sem nenhuma policy e o anon não tem privilégio nelas. O site só chama as funções
-- abaixo (security definer), pelas funções da Vercel (api/*.js).
--
-- Privacidade da análise: guarda só a página, a hora, a largura da tela, um id de sessão aleatório (criado no
-- navegador e apagado ao fechar a aba), o domínio de onde a pessoa veio e, nos cliques, a posição e um rótulo
-- curto do elemento. Nada de IP, cookie, nome ou texto digitado. Tudo com mais de 90 dias é apagado.

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

-- Chave/valor do site: link_download e versao (o que a página /admin, seção Site, salva)
create table if not exists public.iara_site_config (
    chave      text        not null,
    valor      text        not null,
    atualizado timestamptz not null default now(),
    constraint iara_site_config_pkey primary key (chave)
);

create table if not exists public.iara_site_visitas (
    id         bigint      generated always as identity,
    quando     timestamptz not null default now(),
    caminho    text        not null,
    sessao     text        not null,
    largura    integer     not null,
    referencia text,
    constraint iara_site_visitas_pkey primary key (id)
);

-- x vai de 0 a 1 (fração da largura do documento); y é em px do documento, com a altura total ao lado
create table if not exists public.iara_site_cliques (
    id      bigint      generated always as identity,
    quando  timestamptz not null default now(),
    caminho text        not null,
    sessao  text        not null,
    x       real        not null,
    y       integer     not null,
    altura  integer     not null,
    largura integer     not null,
    rotulo  text        not null default '',
    constraint iara_site_cliques_pkey primary key (id)
);

create index if not exists iara_site_visitas_caminho_quando on public.iara_site_visitas (caminho, quando);
create index if not exists iara_site_visitas_quando on public.iara_site_visitas (quando);
create index if not exists iara_site_cliques_caminho_quando on public.iara_site_cliques (caminho, quando);
create index if not exists iara_site_cliques_quando on public.iara_site_cliques (quando);

alter table public.iara_site_config  enable row level security;
alter table public.iara_site_visitas enable row level security;
alter table public.iara_site_cliques enable row level security;

revoke all on table public.iara_site_config, public.iara_site_visitas, public.iara_site_cliques
    from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Funções
-- ---------------------------------------------------------------------------

-- Páginas que a análise aceita (o mesmo conjunto de api/evento.js)
CREATE OR REPLACE FUNCTION public.iara_site_paginas()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
AS $function$ select array['/', '/rankings', '/ao-vivo', '/quem-somos', '/manual-do-jogo', '/404'] $function$;

-- Retenção: apaga o que tem mais de 90 dias
CREATE OR REPLACE FUNCTION public.iara_site_limpar()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    delete from iara_site_visitas where quando < now() - interval '90 days';
    delete from iara_site_cliques where quando < now() - interval '90 days';
$function$;

-- Pública: o que o botão Baixar usa (null = o site cai no link padrão e esconde a versão)
CREATE OR REPLACE FUNCTION public.iara_site_ler_config()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    select jsonb_build_object(
        'link_download', (select valor from iara_site_config where chave = 'link_download'),
        'versao',        (select valor from iara_site_config where chave = 'versao'),
        'atualizado',    (select max(atualizado) from iara_site_config where chave in ('link_download', 'versao')))
$function$;

-- Admin: grava o link (https, até 500 caracteres; vazio volta ao padrão) e a versão (até 40 caracteres; vazia esconde)
CREATE OR REPLACE FUNCTION public.iara_site_salvar_config(p_senha text, p_link text, p_versao text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
    v_resultado text := iara_admin_verificar(p_senha);
    v_link text := nullif(btrim(coalesce(p_link, '')), '');
    v_versao text := nullif(btrim(coalesce(p_versao, '')), '');
begin
    if v_resultado <> 'ok' then
        return jsonb_build_object('ok', false, 'erro', v_resultado, 'bloqueado_ate', iara_admin_bloqueio());
    end if;
    if v_link is not null and (length(v_link) > 500 or v_link !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^[:space:]]*)?$') then
        return jsonb_build_object('ok', false, 'erro', 'dados');
    end if;
    if v_versao is not null and (length(v_versao) > 40 or v_versao !~ '^[[:alnum:] ._+()-]+$') then
        return jsonb_build_object('ok', false, 'erro', 'dados');
    end if;

    if v_link is null then
        delete from iara_site_config where chave = 'link_download';
    else
        insert into iara_site_config (chave, valor, atualizado) values ('link_download', v_link, now())
        on conflict (chave) do update set valor = excluded.valor, atualizado = now();
    end if;
    if v_versao is null then
        delete from iara_site_config where chave = 'versao';
    else
        insert into iara_site_config (chave, valor, atualizado) values ('versao', v_versao, now())
        on conflict (chave) do update set valor = excluded.valor, atualizado = now();
    end if;

    return jsonb_build_object('ok', true) || iara_site_ler_config();
end $function$;

-- Pública: grava um lote de eventos { tipo: 'visita'|'clique', ... }. O que não passa na validação é ignorado.
-- Limites: 60 eventos por lote e, para o banco não encher num ataque, no máximo 3.000 eventos por minuto no total.
CREATE OR REPLACE FUNCTION public.iara_site_registrar(p_eventos jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
    v_e jsonb;
    v_gravados integer := 0;
    v_caminho text;
    v_sessao text;
    v_largura integer;
    v_referencia text;
    v_rotulo text;
    v_x double precision;
    v_y integer;
    v_altura integer;
begin
    if p_eventos is null or jsonb_typeof(p_eventos) <> 'array' or jsonb_array_length(p_eventos) > 60 then
        return 0;
    end if;
    if (select count(*) from iara_site_visitas where quando > now() - interval '1 minute')
     + (select count(*) from iara_site_cliques where quando > now() - interval '1 minute') > 3000 then
        return 0;
    end if;

    for v_e in select value from jsonb_array_elements(p_eventos) loop
        begin
            continue when jsonb_typeof(v_e) <> 'object';
            v_caminho := v_e ->> 'caminho';
            v_sessao := v_e ->> 'sessao';
            continue when v_caminho is null or not (v_caminho = any (iara_site_paginas()));
            continue when v_sessao is null or v_sessao !~ '^[a-z0-9]{8,40}$';
            continue when jsonb_typeof(v_e -> 'largura') <> 'number';
            v_largura := (v_e ->> 'largura')::numeric::integer;
            continue when v_largura < 1 or v_largura > 10000;

            if v_e ->> 'tipo' = 'visita' then
                v_referencia := lower(v_e ->> 'referencia');
                if v_referencia is not null and v_referencia !~ '^[a-z0-9.-]{1,100}$' then v_referencia := null; end if;
                insert into iara_site_visitas (caminho, sessao, largura, referencia) values (v_caminho, v_sessao, v_largura, v_referencia);
                v_gravados := v_gravados + 1;
            elsif v_e ->> 'tipo' = 'clique' then
                continue when jsonb_typeof(v_e -> 'x') <> 'number' or jsonb_typeof(v_e -> 'y') <> 'number'
                           or jsonb_typeof(v_e -> 'altura') <> 'number';
                v_x := (v_e ->> 'x')::double precision;
                v_y := (v_e ->> 'y')::numeric::integer;
                v_altura := (v_e ->> 'altura')::numeric::integer;
                continue when v_x < 0 or v_x > 1 or v_altura < 1 or v_altura > 100000 or v_y < 0 or v_y > v_altura;
                -- Rótulo: até 40 caracteres, sem quebra de linha nem caracteres de controle
                v_rotulo := left(btrim(regexp_replace(coalesce(v_e ->> 'rotulo', ''), '[[:cntrl:]]+', ' ', 'g')), 40);
                insert into iara_site_cliques (caminho, sessao, x, y, altura, largura, rotulo)
                values (v_caminho, v_sessao, v_x, v_y, v_altura, v_largura, v_rotulo);
                v_gravados := v_gravados + 1;
            end if;
        exception when others then
            null; -- Um evento estranho (número enorme, texto no lugar de número) não derruba o lote
        end;
    end loop;

    -- Retenção sem agendador: de vez em quando, quem registra também limpa
    if random() < 0.01 then perform iara_site_limpar(); end if;
    return v_gravados;
end $function$;

-- Admin: visitas (total e sessões únicas), visitas por dia nos últimos 14 dias, cliques mais frequentes e pontos
-- do mapa de calor (amostra de até 5.000). p_caminho null ou '' = todas as páginas; p_largura 'celular' (< 768 px),
-- 'computador' (>= 768 px) ou qualquer outra coisa = todas.
CREATE OR REPLACE FUNCTION public.iara_site_analise(p_senha text, p_caminho text, p_dias integer, p_largura text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
    v_resultado text := iara_admin_verificar(p_senha);
    v_caminho text := nullif(p_caminho, '');
    v_dias integer := least(greatest(coalesce(p_dias, 14), 1), 90);
    v_desde timestamptz;
    v_minimo integer := 0;
    v_maximo integer := 1000000;
    v_resposta jsonb;
begin
    if v_resultado <> 'ok' then
        return jsonb_build_object('ok', false, 'erro', v_resultado, 'bloqueado_ate', iara_admin_bloqueio());
    end if;
    if v_caminho is not null and not (v_caminho = any (iara_site_paginas())) then
        return jsonb_build_object('ok', false, 'erro', 'dados');
    end if;
    if p_largura = 'celular' then v_maximo := 767;
    elsif p_largura = 'computador' then v_minimo := 768;
    end if;
    v_desde := now() - make_interval(days => v_dias);
    perform iara_site_limpar();

    select jsonb_build_object(
        'ok', true,
        'caminho', coalesce(v_caminho, ''),
        'dias', v_dias,
        'largura', case when p_largura in ('celular', 'computador') then p_largura else 'todas' end,
        'visitas', (select count(*) from iara_site_visitas v
                    where v.quando >= v_desde and (v_caminho is null or v.caminho = v_caminho) and v.largura between v_minimo and v_maximo),
        'unicas', (select count(distinct v.sessao) from iara_site_visitas v
                   where v.quando >= v_desde and (v_caminho is null or v.caminho = v_caminho) and v.largura between v_minimo and v_maximo),
        'cliques', (select count(*) from iara_site_cliques c
                    where c.quando >= v_desde and (v_caminho is null or c.caminho = v_caminho) and c.largura between v_minimo and v_maximo),
        -- Sempre os últimos 14 dias, no fuso de Recife, com zero nos dias sem visita
        'por_dia', (select coalesce(jsonb_agg(jsonb_build_object('dia', d.dia, 'visitas', coalesce(t.visitas, 0), 'unicas', coalesce(t.unicas, 0)) order by d.dia), '[]'::jsonb)
                    from (select generate_series((now() at time zone 'America/Recife')::date - 13, (now() at time zone 'America/Recife')::date, interval '1 day')::date as dia) d
                    left join (select (v.quando at time zone 'America/Recife')::date as dia, count(*) as visitas, count(distinct v.sessao) as unicas
                               from iara_site_visitas v
                               where v.quando >= now() - interval '15 days' and (v_caminho is null or v.caminho = v_caminho)
                                 and v.largura between v_minimo and v_maximo
                               group by 1) t on t.dia = d.dia),
        'paginas', (select coalesce(jsonb_agg(jsonb_build_object('caminho', p.caminho, 'visitas', p.visitas, 'unicas', p.unicas) order by p.visitas desc), '[]'::jsonb)
                    from (select v.caminho, count(*) as visitas, count(distinct v.sessao) as unicas from iara_site_visitas v
                          where v.quando >= v_desde and v.largura between v_minimo and v_maximo group by v.caminho) p),
        'top', (select coalesce(jsonb_agg(jsonb_build_object('rotulo', t.rotulo, 'cliques', t.cliques) order by t.cliques desc), '[]'::jsonb)
                from (select c.rotulo, count(*) as cliques from iara_site_cliques c
                      where c.quando >= v_desde and (v_caminho is null or c.caminho = v_caminho) and c.largura between v_minimo and v_maximo
                      group by c.rotulo order by count(*) desc limit 15) t),
        -- Pontos do mapa de calor: só com uma página escolhida (páginas diferentes não se sobrepõem)
        'pontos', case when v_caminho is null then '[]'::jsonb else
                  (select coalesce(jsonb_agg(jsonb_build_array(round(s.x::numeric, 4), s.y, s.altura, s.largura)), '[]'::jsonb)
                   from (select c.x, c.y, c.altura, c.largura from iara_site_cliques c
                         where c.quando >= v_desde and c.caminho = v_caminho and c.largura between v_minimo and v_maximo
                         order by random() limit 5000) s) end)
    into v_resposta;
    return v_resposta;
end $function$;

-- Pública: ranking com página (a página /rankings lista todos). Mesma ordem e mesmo filtro de regras e de ranking
-- atual de iara_ler_ranking; até 500 por pedido, a partir de p_deslocamento.
CREATE OR REPLACE FUNCTION public.iara_site_ler_ranking(p_tipo text, p_limite integer DEFAULT 100, p_deslocamento integer DEFAULT 0)
 RETURNS TABLE(nome text, segundos integer, abates integer, nivel integer, chefes integer, personagem integer, venceu boolean, pontos integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    select r.nome, r.segundos, r.abates, r.nivel, r.chefes, r.personagem, r.venceu, r.pontos
    from iara_ranking r
    where r.evento = iara_evento_atual() and r.tipo = p_tipo and r.regras = iara_regras_atual()
    order by r.pontos desc, r.chefes desc, r.segundos asc, r.registrado_em asc
    limit least(greatest(coalesce(p_limite, 100), 1), 500)
    offset least(greatest(coalesce(p_deslocamento, 0), 0), 100000)
$function$;

-- ---------------------------------------------------------------------------
-- Permissões: o site (anon) só executa as funções públicas; as auxiliares, ninguém
-- ---------------------------------------------------------------------------

revoke all on function public.iara_site_paginas() from public, anon, authenticated, service_role;
revoke all on function public.iara_site_limpar() from public, anon, authenticated, service_role;
revoke all on function public.iara_site_ler_config() from public, anon, authenticated, service_role;
grant execute on function public.iara_site_ler_config() to anon;
revoke all on function public.iara_site_salvar_config(text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.iara_site_salvar_config(text, text, text) to anon;
revoke all on function public.iara_site_registrar(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.iara_site_registrar(jsonb) to anon;
revoke all on function public.iara_site_analise(text, text, integer, text) from public, anon, authenticated, service_role;
grant execute on function public.iara_site_analise(text, text, integer, text) to anon;
revoke all on function public.iara_site_ler_ranking(text, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.iara_site_ler_ranking(text, integer, integer) to anon;
