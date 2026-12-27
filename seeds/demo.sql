-- Terra Lens — optional demo archive seed (LOCAL DEVELOPMENT / SHOWCASE ONLY).
-- Re-running replaces all rows. Do not apply to a live production archive.
PRAGMA foreign_keys = OFF;
DELETE FROM review_actions;
DELETE FROM photos;
DELETE FROM collections;
DELETE FROM upload_quota;
DELETE FROM users;

INSERT INTO users (id, email, display_name, role, created_at) VALUES
  ('usr_guest', 'guest@terra-lens.local', '匿名观察者', 'visitor', '2026-01-01T00:00:00.000Z'),
  ('usr_admin', 'admin@terra-lens.test', '顾清和', 'admin', '2026-01-05T09:00:00.000Z'),
  ('usr_reviewer', 'reviewer@terra-lens.test', '苏禾', 'reviewer', '2026-01-05T09:10:00.000Z'),
  ('usr_visitor', 'visitor@terra-lens.test', '江栗', 'visitor', '2026-02-11T08:00:00.000Z'),
  ('usr_lin', 'lin@terra-lens.test', '林知遥', 'visitor', '2026-02-18T08:00:00.000Z'),
  ('usr_zhou', 'zhou@terra-lens.test', '周野', 'visitor', '2026-02-20T08:00:00.000Z'),
  ('usr_shen', 'shen@terra-lens.test', '沈岚', 'visitor', '2026-02-22T08:00:00.000Z'),
  ('usr_xu', 'xu@terra-lens.test', '许潮生', 'visitor', '2026-02-24T08:00:00.000Z'),
  ('usr_chen', 'chen@terra-lens.test', '陈屿', 'visitor', '2026-02-26T08:00:00.000Z');

INSERT INTO collections (id, user_id, title, slug, theme, cover_image_id, description, status, featured, featured_order, created_at, updated_at) VALUES
  ('col_mist_line', 'usr_lin', '雾线以南', 'south-of-the-mist-line', '高原湿地', 'demo:egret', '沿着若尔盖的雾线往南，记录大白鹭、夜鹭与鹤群在高原湿地停驻的六个清晨。水位比去年低了十二厘米，但迁徙的节拍没有迟到。', 'approved', 1, 1, '2026-10-18T06:20:00.000Z', '2026-10-18T06:20:00.000Z'),
  ('col_moon', 'usr_zhou', '月相之下', 'beneath-the-moon', '夜行性鸟兽', 'demo:owl-ural', '从暮色四合到凌晨四点，在滇西北的冷杉林里等待鸮类、赤狐与狍子。红外相机之外，我们想用可见光保留它们不被打扰的日常。', 'approved', 1, 2, '2026-10-12T10:15:00.000Z', '2026-10-12T10:15:00.000Z'),
  ('col_moss', 'usr_shen', '苔藓时钟', 'the-moss-clock', '温带雨林', 'demo:mushrooms', '温带雨林的生长以十年为单位。倒木上的菌类、苔藓里的蕨类与穿过树冠的雾，构成了一座慢得几乎静止的时钟。', 'approved', 1, 3, '2026-09-28T03:40:00.000Z', '2026-09-28T03:40:00.000Z'),
  ('col_tide', 'usr_xu', '潮间带来信', 'letters-from-the-intertidal', '海岸与潮间带', 'demo:orca', '退潮后的四十分钟，岩礁与潮池显露出另一座森林。虎鲸的背鳍、鸥鸟、绿海龟与石缝里的生命，都在讲述同一片海。', 'approved', 1, 4, '2026-09-09T14:05:00.000Z', '2026-09-09T14:05:00.000Z'),
  ('col_snow', 'usr_chen', '雪线之上', 'above-the-snowline', '高山冰缘', 'demo:snowpeak', '在雪线上下往返七日，等待云层打开山峰的十二分钟。冰川融水、高山湖泊与石缝里的垫状植物，让稀薄空气有了具体的形状。', 'approved', 1, 5, '2026-08-25T22:30:00.000Z', '2026-08-25T22:30:00.000Z'),
  ('col_shore', 'usr_visitor', '湖岸拾遗', 'shoreline-fragments', '淡水湖岸', 'demo:gull', '在洱海与西湖岸边拾起的几帧日常：一截浮木、一只歇脚的鸥，以及水面替天空保存的倒影。', 'approved', 0, NULL, '2026-11-18T07:10:00.000Z', '2026-11-18T07:10:00.000Z'),
  ('col_pending_lake', 'usr_visitor', '湖心来信', 'letters-from-the-lake', '淡水湖泊', 'demo:lakefog', '连续三个清晨的湖面都被雾覆盖，只留下鸟鸣和偶尔划开水面的波纹。这是一组仍在整理中的湖泊观察。', 'pending', 0, NULL, '2026-12-19T05:45:00.000Z', '2026-12-19T05:45:00.000Z');

INSERT INTO photos (id, user_id, collection_id, r2_key, image_id, title, species_name, location, shot_at, exif_json, width, height, status, reviewed_by, reviewed_at, created_at) VALUES
  ('ph_egret', 'usr_lin', 'col_mist_line', NULL, 'demo:egret', '雾中涉水', '大白鹭 · Ardea alba', '若尔盖 · 花湖湿地', '2026-09-14', '{"camera":"Sony α1 II","lens":"FE 600mm F4 GM OSS","aperture":"f/4","shutter":"1/1600s","iso":"ISO 640"}', 2000, 1334, 'approved', 'usr_reviewer', '2026-09-18T07:10:00.000Z', '2026-09-18T07:10:00.000Z'),
  ('ph_heron', 'usr_lin', 'col_mist_line', NULL, 'demo:heron', '芦苇边的哨兵', '夜鹭 · Nycticorax nycticorax', '若尔盖 · 黑河牧场', '2026-09-15', '{"camera":"Sony α1 II","lens":"FE 600mm F4 GM OSS","aperture":"f/4.5","shutter":"1/1000s","iso":"ISO 800"}', 2000, 2000, 'approved', 'usr_reviewer', '2026-09-18T07:12:00.000Z', '2026-09-18T07:12:00.000Z'),
  ('ph_crane_frost', 'usr_lin', 'col_mist_line', NULL, 'demo:crane-frost', '霜地上的鹤', '沙丘鹤 · Antigone canadensis', '若尔盖 · 热尔大坝', '2026-09-16', '{"camera":"Nikon Z9","lens":"NIKKOR Z 800mm f/6.3 VR S","aperture":"f/6.3","shutter":"1/2000s","iso":"ISO 900"}', 2000, 2000, 'approved', 'usr_reviewer', '2026-09-18T07:14:00.000Z', '2026-09-18T07:14:00.000Z'),
  ('ph_crane_meadow', 'usr_lin', 'col_mist_line', NULL, 'demo:crane-meadow', '浅滩上的红额', '白枕鹤 · Antigone vipio', '若尔盖 · 麦溪湿地', '2026-09-17', '{"camera":"Nikon Z9","lens":"NIKKOR Z 600mm f/4 TC VR S","aperture":"f/4","shutter":"1/1600s","iso":"ISO 640"}', 2000, 3000, 'approved', 'usr_reviewer', '2026-09-18T07:16:00.000Z', '2026-09-18T07:16:00.000Z'),
  ('ph_owl_ural', 'usr_zhou', 'col_moon', NULL, 'demo:owl-ural', '冷杉深处的凝视', '长尾林鸮 · Strix uralensis', '滇西北 · 白马雪山', '2026-10-02', '{"camera":"Nikon Z8","lens":"NIKKOR Z 400mm f/4.5 VR S","aperture":"f/4.5","shutter":"1/60s","iso":"ISO 3200"}', 2000, 1334, 'approved', 'usr_reviewer', '2026-10-06T15:20:00.000Z', '2026-10-06T15:20:00.000Z'),
  ('ph_barred_owl', 'usr_zhou', 'col_moon', NULL, 'demo:barred-owl', '枝桠间的横斑', '横斑林鸮 · Strix varia', '俄亥俄 · 列克星敦', '2026-02-27', '{"camera":"Nikon D810","lens":"AF-S 105mm f/2.8G Micro","aperture":"f/3","shutter":"1/250s","iso":"ISO 1600"}', 2000, 2997, 'approved', 'usr_reviewer', '2026-10-06T15:22:00.000Z', '2026-10-06T15:22:00.000Z'),
  ('ph_fox', 'usr_zhou', 'col_moon', NULL, 'demo:fox', '雪线上的赤影', '赤狐 · Vulpes vulpes', '北海道 · 知床', '2026-01-22', '{"camera":"Canon EOS R5","lens":"RF 200-800mm f/6.3-9 IS USM","aperture":"f/7.1","shutter":"1/500s","iso":"ISO 1250"}', 2200, 1464, 'approved', 'usr_reviewer', '2026-10-06T15:24:00.000Z', '2026-10-06T15:24:00.000Z'),
  ('ph_deer_mist', 'usr_zhou', 'col_moon', NULL, 'demo:deer-mist', '雾里的两只鹿', '东方狍 · Capreolus pygargus', '滇西北 · 纳帕海', '2026-10-03', '{"camera":"Sony α7R V","lens":"FE 200-600mm F5.6-6.3 G OSS","aperture":"f/6.3","shutter":"1/500s","iso":"ISO 2000"}', 2000, 1333, 'approved', 'usr_reviewer', '2026-10-06T15:26:00.000Z', '2026-10-06T15:26:00.000Z'),
  ('ph_mushrooms', 'usr_shen', 'col_moss', NULL, 'demo:mushrooms', '倒木上的胶孔菌', '胶孔菌 · Panellus stipticus', '浙南 · 百山祖', '2026-07-19', '{"camera":"Fujifilm GFX100 II","lens":"GF120mm F4 Macro","aperture":"f/8","shutter":"1/15s","iso":"ISO 100"}', 2000, 1333, 'approved', 'usr_reviewer', '2026-09-22T04:05:00.000Z', '2026-09-22T04:05:00.000Z'),
  ('ph_cup_mushrooms', 'usr_shen', 'col_moss', NULL, 'demo:cup-mushrooms', '苔藓里的杯状伞', '杯伞属 · Clitocybe sp.', '浙南 · 凤阳山', '2026-07-20', '{"camera":"Fujifilm GFX100 II","lens":"GF120mm F4 Macro","aperture":"f/5.6","shutter":"1/20s","iso":"ISO 200"}', 2000, 1330, 'approved', 'usr_reviewer', '2026-09-22T04:07:00.000Z', '2026-09-22T04:07:00.000Z'),
  ('ph_fern_stump', 'usr_shen', 'col_moss', NULL, 'demo:fern-stump', '树桩上的新蕨', '蹄盖蕨 · Athyrium sp.', '闽北 · 武夷山', '2026-08-31', '{"camera":"Sony α7 IV","lens":"FE 90mm F2.8 Macro G OSS","aperture":"f/4","shutter":"1/40s","iso":"ISO 400"}', 2000, 3000, 'approved', 'usr_reviewer', '2026-09-22T04:09:00.000Z', '2026-09-22T04:09:00.000Z'),
  ('ph_fern_dark', 'usr_shen', 'col_moss', NULL, 'demo:fern-dark', '深绿里的羽片', '凤尾蕨 · Pteris sp.', '台南 · 阿里山', '2026-05-08', '{"camera":"vivo X200 Pro","lens":"蔡司 2 亿像素 APO 长焦","aperture":"f/2.67","shutter":"1/100s","iso":"ISO 420"}', 2000, 2667, 'approved', 'usr_reviewer', '2026-09-22T04:11:00.000Z', '2026-09-22T04:11:00.000Z'),
  ('ph_mist_forest', 'usr_shen', 'col_moss', NULL, 'demo:mist-forest', '雨林的呼吸', '温带雨林 · 冷杉与铁杉群落', '浙南 · 百山祖', '2026-07-21', '{"camera":"Fujifilm GFX100 II","lens":"GF32-64mm F4 R LM WR","aperture":"f/11","shutter":"1/8s","iso":"ISO 100"}', 2200, 1467, 'approved', 'usr_reviewer', '2026-09-22T04:13:00.000Z', '2026-09-22T04:13:00.000Z'),
  ('ph_orca', 'usr_xu', 'col_tide', NULL, 'demo:orca', '背鳍划开清晨', '虎鲸 · Orcinus orca', '挪威 · 特罗姆瑟外海', '2026-06-12', '{"camera":"Sony α1 II","lens":"FE 400-800mm F6.3-8 G OSS","aperture":"f/8","shutter":"1/1600s","iso":"ISO 1250"}', 2000, 1334, 'approved', 'usr_reviewer', '2026-09-02T18:00:00.000Z', '2026-09-02T18:00:00.000Z'),
  ('ph_tide_rocks', 'usr_xu', 'col_tide', NULL, 'demo:tide-rocks', '退潮后的黑色礁脉', '潮间带岩礁 · 藤壶与贻贝群落', '菲利普岛 · 夏岛', '2026-04-06', '{"camera":"Nikon D500","lens":"AF-S 70-200mm f/2.8E FL ED VR","aperture":"f/11","shutter":"1/25s","iso":"ISO 100"}', 2000, 1331, 'approved', 'usr_reviewer', '2026-09-02T18:02:00.000Z', '2026-09-02T18:02:00.000Z'),
  ('ph_tidal_pools', 'usr_xu', 'col_tide', NULL, 'demo:tidal-pools', '水洼里的天空', '潮池 · 石莼与海葵群落', '卡萨布兰卡 · 大西洋岸', '2026-05-25', '{"camera":"realme C53","lens":"广角主摄","aperture":"f/1.9","shutter":"1/2000s","iso":"ISO 100"}', 2000, 1506, 'approved', 'usr_reviewer', '2026-09-02T18:04:00.000Z', '2026-09-02T18:04:00.000Z'),
  ('ph_sea_turtle', 'usr_xu', 'col_tide', NULL, 'demo:sea-turtle', '蓝水中的滑翔', '绿海龟 · Chelonia mydas', '西沙群岛 · 永乐环礁', '2026-03-18', '{"camera":"Canon EOS R5","lens":"RF 15-35mm F2.8 L IS USM","aperture":"f/9","shutter":"1/160s","iso":"ISO 320"}', 1920, 1200, 'approved', 'usr_reviewer', '2026-09-02T18:06:00.000Z', '2026-09-02T18:06:00.000Z'),
  ('ph_kingfisher', 'usr_xu', 'col_tide', NULL, 'demo:kingfisher', '河岸的蓝宝石', '普通翠鸟 · Alcedo atthis', '婺源 · 饶河', '2026-05-02', '{"camera":"Nikon Z9","lens":"NIKKOR Z 800mm f/6.3 VR S","aperture":"f/6.3","shutter":"1/1250s","iso":"ISO 640"}', 2200, 1469, 'approved', 'usr_reviewer', '2026-09-02T18:08:00.000Z', '2026-09-02T18:08:00.000Z'),
  ('ph_snowpeak', 'usr_chen', 'col_snow', NULL, 'demo:snowpeak', '云上的第一束光', '高山冰缘带 · 角峰与冰斗', '安第斯 · 瓦伊瓦什山脉', '2025-08-19', '{"camera":"Canon EOS RP","lens":"RF 70-200mm F4 L IS USM","aperture":"f/8","shutter":"1/500s","iso":"ISO 100"}', 2000, 1125, 'approved', 'usr_reviewer', '2026-08-20T11:00:00.000Z', '2026-08-20T11:00:00.000Z'),
  ('ph_snowpeak_cloud', 'usr_chen', 'col_snow', NULL, 'demo:snowpeak-cloud', '雪峰的侧影', '高山冰缘带 · 永久积雪区', '喀喇昆仑 · 加舒尔布鲁姆', '2025-07-26', '{"camera":"Sony α7R V","lens":"FE 70-200mm F4 Macro G OSS II","aperture":"f/9","shutter":"1/640s","iso":"ISO 100"}', 2000, 1334, 'approved', 'usr_reviewer', '2026-08-20T11:02:00.000Z', '2026-08-20T11:02:00.000Z'),
  ('ph_alpine_lake', 'usr_chen', 'col_snow', NULL, 'demo:alpine-lake', '冰川写给湖水的信', '高山湖泊 · 冰川融水', '落基山 · 梦莲湖', '2025-09-03', '{"camera":"Canon EOS R5","lens":"RF 24-70mm F2.8 L IS USM","aperture":"f/11","shutter":"1/125s","iso":"ISO 100"}', 2200, 1467, 'approved', 'usr_reviewer', '2026-08-20T11:04:00.000Z', '2026-08-20T11:04:00.000Z'),
  ('ph_yosemite', 'usr_chen', 'col_snow', NULL, 'demo:yosemite', '花岗岩与松林', '高山针叶林 · 黄松与冷杉', '内华达山脉 · 优胜美地', '2025-09-06', '{"camera":"Canon EOS R5","lens":"RF 24-70mm F2.8 L IS USM","aperture":"f/10","shutter":"1/160s","iso":"ISO 100"}', 2200, 1467, 'approved', 'usr_reviewer', '2026-08-20T11:06:00.000Z', '2026-08-20T11:06:00.000Z'),
  ('ph_gull', 'usr_visitor', 'col_shore', NULL, 'demo:gull', '浮木上的歇脚', '黑头鸥 · Chroicocephalus ridibundus', '洱海 · 龙龛码头', '2026-03-08', '{"camera":"Nikon COOLPIX B700","lens":"内置 4.3–258mm","aperture":"f/8","shutter":"1/500s","iso":"ISO 100"}', 2000, 1458, 'approved', 'usr_reviewer', '2026-11-18T06:30:00.000Z', '2026-11-18T06:30:00.000Z'),
  ('ph_pending_lakefog', 'usr_visitor', 'col_pending_lake', NULL, 'demo:lakefog', '雾里的黑水鸡', '黑水鸡 · Gallinula chloropus', '杭州 · 西溪湿地', '2026-11-08', '{"camera":"Nikon Z8","lens":"NIKKOR Z 400mm f/4.5 VR S","aperture":"f/4.5","shutter":"1/640s","iso":"ISO 800"}', 2000, 1333, 'pending', NULL, NULL, '2026-12-19T05:40:00.000Z'),
  ('ph_pending_pier', 'usr_visitor', 'col_pending_lake', NULL, 'demo:pier-dawn', '清晨六点的栈桥', '湖畔芦苇群落 · Phragmites australis', '大理 · 洱海', '2026-11-16', '{"camera":"Sony α7 IV","lens":"FE 24-70mm F2.8 GM II","aperture":"f/8","shutter":"1/125s","iso":"ISO 100"}', 2000, 3004, 'pending', NULL, NULL, '2026-12-19T05:42:00.000Z');

INSERT INTO review_actions (target_type, target_id, actor_email, action, note, created_at) VALUES
  ('collection', 'col_mist_line', 'reviewer@terra-lens.test', 'approve', '叙事与影像质量都很完整，建议首页推荐。', '2026-10-18T06:20:00.000Z'),
  ('collection', 'col_moon', 'reviewer@terra-lens.test', 'approve', '影像与文字信息一致，同意收录。', '2026-10-12T10:15:00.000Z'),
  ('collection', 'col_moss', 'reviewer@terra-lens.test', 'approve', '影像与文字信息一致，同意收录。', '2026-09-28T03:40:00.000Z'),
  ('collection', 'col_tide', 'reviewer@terra-lens.test', 'approve', '影像与文字信息一致，同意收录。', '2026-09-09T14:05:00.000Z'),
  ('collection', 'col_snow', 'reviewer@terra-lens.test', 'approve', '影像与文字信息一致，同意收录。', '2026-08-25T22:30:00.000Z'),
  ('collection', 'col_shore', 'reviewer@terra-lens.test', 'approve', '影像与文字信息一致，同意收录。', '2026-11-18T07:10:00.000Z');

PRAGMA foreign_keys = ON;
