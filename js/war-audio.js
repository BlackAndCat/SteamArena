// 本机战争参考混音。试听台和战斗共用分组、变体数与文件名；没有本地音源时沿用原声。
window.SA = window.SA || {};
SA.WarAudio = (() => {
  const fire = {}, hit = {}, bank = {};
  function group(kind, key, ids, vol, limit, n = 1) {
    const name = `war.${kind}.${key}`;
    bank[name] = {
      path: `generated/war/${kind}-${key}`, n, vol, limit,
      // 音频引擎的 pitch 表示随机浮动幅度。
      pitch: key === 'giant' ? 0 : n > 1 ? 0.022 : 0.035,
    };
    for (const id of ids.split(' ')) (kind === 'weapon' ? fire : hit)[id] = name;
  }
  group('weapon', 'giant', 'cannon_giant', 1.08, 2);
  bank['war.weapon.giant'].bus = 'cinema'; // 序战退低场地声时仍保留炮口与耳鸣。
  group('weapon', 'mortar', 'mortar mortar_s', 0.92, 3);
  group('weapon', 'heavy', 'cannon_heavy siege_cannon', 1, 3);
  group('weapon', 'medium', 'cannon_m cannon side_cannon knight_cannon scatter_gun', 0.89, 4);
  group('weapon', 'small', 'cannon_s', 0.82, 4);
  group('weapon', 'autocannon', 'mg', 0.69, 5, 3);
  group('weapon', 'machine-gun', 'mg2 mg_s mg_heavy knight_gun', 0.5, 6, 3);
  group('weapon', 'rack', 'rocket_rack', 0.75, 4);
  group('weapon', 'harpoon', 'harpoon', 0.78, 3);
  group('weapon', 'mine', 'mine_layer', 0.55, 3);
  group('weapon', 'flame', 'flamer', 0.43, 4);
  group('weapon', 'steam', 'steamjet', 0.44, 4);
  group('weapon', 'water', 'water_cannon', 0.68, 3);

  group('hit', 'plate-small', 'plate periscope autoloader rangefinder gyroscope reverse_jet smoke_stack stabilizer', 0.66, 6);
  group('hit', 'plate-large', 'buffer_armor open_frame bucket', 0.78, 5);
  group('hit', 'armor-light', 'armor slope_armor', 0.72, 5);
  group('hit', 'armor-heavy', 'armor_heavy knight_shield boss_ram', 0.87, 4);
  group('hit', 'pressure', 'boiler boiler_s boiler_l pressure_tank pressure_chamber boss_core', 0.83, 4);
  group('hit', 'water', 'tank_s tank_tall water water_l', 0.85, 4);
  group('hit', 'cockpit', 'cockpit helmet mech_helm cockpit_pair copilot boss_lens', 0.76, 4);
  group('hit', 'radiator', 'radiator condenser', 0.62, 5);
  group('hit', 'chassis', 'track quad biped leg_spring leg_booster flywheel', 0.8, 5);
  group('hit', 'weapon', 'knight_fist knight_hammer knight_sword piston spike', 0.71, 5);
  for (const id of Object.keys(fire)) hit[id] = 'war.hit.weapon';
  return { fire, hit, bank, enabled: /[?&]warAudio=1(?:&|$)/.test(window.location?.search || '') };
})();
