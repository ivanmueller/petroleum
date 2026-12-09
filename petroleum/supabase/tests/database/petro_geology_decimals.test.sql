-- The geology tables keep the Survey's exact decimals (F-379-8,
-- 20261225010000_petro_geology_exact_decimals.sql). One transaction, rolled back. Synthetic
-- wells and samples only. Access is unchanged and held by petro_geology.test.sql.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(15);

select ok((select petro.schema_version()) >= 36, 'the schema is at version 36 or later');

-- Every measurement column is a number with no precision or scale: none rounds.
select is(
  (select count(*)::int from pg_attribute a
   where a.attrelid = 'petro.maturity_samples'::regclass
     and a.attname in ('s1', 's2', 's3', 'tmax_c', 'toc_pct', 'hydrogen_index', 'oxygen_index',
                       'production_index', 'ro_calc_pct')
     and a.atttypid = 'numeric'::regtype and a.atttypmod = -1),
  9,
  'the nine measurements of a sample are numbers of any scale'
);
select is(
  (select format_type(a.atttypid, a.atttypmod) from pg_attribute a
   where a.attrelid = 'petro.formation_pick_wells'::regclass and a.attname = 'tvd_m'),
  'numeric[]',
  'a pick''s depths are numbers of any scale'
);

insert into petro.formation_pick_names (id, name, surface)
values (1, 'Ireton Formation top', '67_D_Ir_FS_Gr_G_top'), (2, 'Duvernay Formation top', '68_D_Dv_Mu_top');
insert into petro.formation_pick_wells (uwi, licence_number, longitude, latitude, names, tvd_m, sources)
values ('00/11-23-030-27W4/0', '0999999', -116.5, 54.2, '{1,2}', '{3010.5,1234.56}', '{1,2}');
insert into petro.maturity_samples (sample_id, run, site, longitude, latitude, sample_type, s1, s2,
  tmax_c, hydrogen_index, oxygen_index, production_index, ro_calc_pct)
values (9999001, 1, 'well', -116.5, 54.2, 'core', 0.1234567, 12.345678, 441.2345,
        345.678901234567891, 12.345678901234567, 0.12345678901234567, -0.12345678901234567);

select is(
  (select tvd_m::text from petro.formation_pick_wells),
  '{3010.5,1234.56}',
  'a pick''s depth given to the centimetre is kept to the centimetre'
);
select is(
  (select concat_ws(' ', s1, s2, tmax_c, hydrogen_index, oxygen_index, production_index, ro_calc_pct)
   from petro.maturity_samples),
  '0.1234567 12.345678 441.2345 345.678901234567891 12.345678901234567 0.12345678901234567 -0.12345678901234567',
  'every decimal of a sample''s measurements is kept'
);

-- The range checks stay.
select throws_ok(
  $$insert into petro.formation_pick_wells (uwi, licence_number, longitude, latitude, names, tvd_m, sources)
    values ('00/11-23-030-27W4/2', '', -116.5, 54.2, '{1}', '{9000.01}', '{1}')$$,
  '23514', null, 'a depth past 9,000 m is refused'
);
select throws_ok(
  $$insert into petro.formation_pick_wells (uwi, licence_number, longitude, latitude, names, tvd_m, sources)
    values ('00/11-23-030-27W4/2', '', -116.5, 54.2, '{1}', '{-0.01}', '{1}')$$,
  '23514', null, 'a depth above the kelly bushing is refused'
);
select throws_ok(
  $$insert into petro.maturity_samples (sample_id, run, site, longitude, latitude, sample_type, tmax_c)
    values (9999002, 1, 'well', -116.5, 54.2, 'core', 999.01)$$,
  '23514', null, 'a Tmax past 999 °C is refused'
);
select throws_ok(
  $$insert into petro.maturity_samples (sample_id, run, site, longitude, latitude, sample_type, toc_pct)
    values (9999003, 1, 'well', -116.5, 54.2, 'core', 100.001)$$,
  '23514', null, 'a TOC past 100 per cent is refused'
);
select throws_ok(
  $$insert into petro.formation_pick_wells (uwi, licence_number, longitude, latitude, names, tvd_m, sources)
    values ('00/11-23-030-27W4/3', '', -116.5, 54.2, '{1,2}', '{1.5}', '{1,2}')$$,
  '23514', null, 'a well''s three lists are still of one length'
);

-- Infinity and NaN, which a number of any scale would take, are refused (F-379-8-R1-02).
select throws_ok(
  $$insert into petro.maturity_samples (sample_id, run, site, longitude, latitude, sample_type, s2)
    values (9999004, 1, 'well', -116.5, 54.2, 'core', 'Infinity')$$,
  '23514', null, 'an infinite S2 is refused'
);
select throws_ok(
  $$insert into petro.maturity_samples (sample_id, run, site, longitude, latitude, sample_type, hydrogen_index)
    values (9999005, 1, 'well', -116.5, 54.2, 'core', '-Infinity')$$,
  '23514', null, 'a negative infinite hydrogen index is refused'
);
select throws_ok(
  $$insert into petro.maturity_samples (sample_id, run, site, longitude, latitude, sample_type, ro_calc_pct)
    values (9999006, 1, 'well', -116.5, 54.2, 'core', 'NaN')$$,
  '23514', null, 'a reflectance that is not a number is refused'
);
select throws_ok(
  $$insert into petro.formation_pick_wells (uwi, licence_number, longitude, latitude, names, tvd_m, sources)
    values ('00/11-23-030-27W4/4', '', -116.5, 54.2, '{1}', '{Infinity}', '{1}')$$,
  '23514', null, 'an infinite depth is refused'
);
select lives_ok(
  $$insert into petro.maturity_samples (sample_id, run, site, longitude, latitude, sample_type, s3, oxygen_index)
    values (9999007, 1, 'well', -116.5, 54.2, 'core', 0.000000000000001, 98765.4321098765)$$,
  'a finite measurement of many decimals is taken'
);

select * from finish();
rollback;
