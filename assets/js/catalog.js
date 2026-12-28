(function () {
  'use strict';

  var B18 = window.B18 = window.B18 || {};

  // 可扩展演示目录：只有项目名称、单位、标签、做法与配色示意。
  // 除标注 official 的条目外，不包含任何企业报价；单价一律由使用者在扩展方案中填写并标“演示”。
  var COLOR_FAMILIES = [
    { id: 'neutral', name: '中性', hint: '米白、浅灰与低饱和中性色' },
    { id: 'warm',    name: '暖调', hint: '奶咖、杏色与陶土色系' },
    { id: 'cool',    name: '冷调', hint: '雾蓝与灰蓝' },
    { id: 'natural', name: '自然', hint: '豆绿、鼠尾草绿与墨绿' }
  ];

  var COLORS = [
    // 官方样例两色（保留原 id，兼容旧状态）
    { id: 'cream', name: '米白', en: 'CREAM', family: 'neutral', official: true, wall: '#efe6d5', note: '温暖、显亮', desc: '暖调米白，柔和提亮，保留木地板的温度感。' },
    { id: 'grey', name: '浅灰', en: 'GREY', family: 'neutral', official: true, wall: '#d7dbd8', note: '冷静、耐看', desc: '低饱和浅灰，安静克制，现代感更强。' },
    // 演示色卡 14 色
    { id: 'warm_white', name: '暖白', en: 'WARM WHITE', family: 'neutral', official: false, wall: '#f6f0e4', note: '柔和、百搭', desc: '比纯白更柔和，适合采光一般的房间。' },
    { id: 'oatmeal', name: '燕麦白', en: 'OATMEAL', family: 'neutral', official: false, wall: '#e7dcc8', note: '低饱和、自然', desc: '带一点灰度的燕麦色，安静耐看。' },
    { id: 'graphite', name: '石墨灰', en: 'GRAPHITE', family: 'neutral', official: false, wall: '#8a8f94', note: '克制、偏冷', desc: '较深的中性灰，适合做单面背景墙。' },
    { id: 'milk_coffee', name: '奶咖', en: 'MILK COFFEE', family: 'warm', official: false, wall: '#d8c2aa', note: '温润、耐脏', desc: '带奶感的浅咖色，和木地板容易协调。' },
    { id: 'apricot', name: '浅杏', en: 'APRICOT', family: 'warm', official: false, wall: '#ecd3b2', note: '明快、偏暖', desc: '比米白更暖一些的杏色，提亮空间。' },
    { id: 'light_camel', name: '浅驼', en: 'LIGHT CAMEL', family: 'warm', official: false, wall: '#d3bea2', note: '沉稳、柔和', desc: '浅驼色增加空间的包裹感，不显沉闷。' },
    { id: 'terracotta', name: '陶土粉', en: 'TERRACOTTA', family: 'warm', official: false, wall: '#dfb4a3', note: '柔和、带一点陶土色', desc: '低饱和陶土粉，暖而不甜腻。' },
    { id: 'dusty_rose', name: '藕粉', en: 'DUSTY ROSE', family: 'warm', official: false, wall: '#d9b7b2', note: '温柔、低饱和', desc: '偏灰的藕粉色，适合卧室或背景墙。' },
    { id: 'cocoa', name: '可可棕', en: 'COCOA', family: 'warm', official: false, wall: '#a98a74', note: '更深的暖棕', desc: '较深的暖棕，建议只做单面墙或局部。' },
    { id: 'mist_blue', name: '雾蓝', en: 'MIST BLUE', family: 'cool', official: false, wall: '#b7cdd7', note: '清爽、安静', desc: '带灰度的浅蓝，清爽不刺眼。' },
    { id: 'gray_blue', name: '灰蓝', en: 'GRAY BLUE', family: 'cool', official: false, wall: '#90a8ba', note: '克制、耐看', desc: '蓝与灰之间，适合书房或客厅背景墙。' },
    { id: 'pea_green', name: '豆绿', en: 'PEA GREEN', family: 'natural', official: false, wall: '#c9d4bd', note: '清新、自然', desc: '浅豆绿带出一点自然气息，配木地板自然。' },
    { id: 'sage', name: '鼠尾草绿', en: 'SAGE', family: 'natural', official: false, wall: '#a9bfa7', note: '低饱和、安静', desc: '灰调的鼠尾草绿，安静耐看。' },
    { id: 'ink_green', name: '墨绿', en: 'INK GREEN', family: 'natural', official: false, wall: '#477064', note: '复古、稳重', desc: '较深的墨绿，适合单面墙或局部点缀。' }
  ].map(function (c) {
    c.img = 'assets/img/room-' + c.id + '.webp';
    return c;
  });

  var CATEGORIES = [
    { id: 'walls', name: '墙顶面', hint: '涂刷、基层修补与线条' },
    { id: 'floor', name: '地面', hint: '木地板、瓷砖与收口' },
    { id: 'doors', name: '门窗', hint: '门扇、门套、五金与窗边' },
    { id: 'cabinets', name: '柜体与台面', hint: '门板、台面与柜体五金' },
    { id: 'mep', name: '水电与设备', hint: '开关、灯具与卫浴五金' }
  ];

  var UNITS = ['平方米', '种', '项', '米', '处', '块', '扇', '套', '个', '组'];

  function item(id, name, categoryId, defaultUnit, tags, materialName, official) {
    return {
      id: id,
      name: name,
      categoryId: categoryId,
      defaultUnit: defaultUnit,
      tags: tags,
      materialName: materialName,
      official: !!official
    };
  }

  var LIBRARY = [
    // 墙顶面
    item('wall_paint', '墙面涂刷', 'walls', '平方米', ['净味面漆', '耐擦洗', '浅色系', '局部修补'], '墙面涂料', true),
    item('ceiling_paint', '顶面涂刷', 'walls', '平方米', ['净味面漆', '白色系', '局部修补'], '顶面涂料'),
    item('wall_base_repair', '墙面基层修补', 'walls', '平方米', ['局部铲除', '防潮底漆', '贴网格布', '找平腻子'], '基层修补材料'),
    item('edge_peeling', '窗边起皮', 'walls', '平方米', ['局部铲补', '贴网格布', '防霉封闭', '窗台密封'], '窗边修补材料', true),
    item('plaster_cornice', '石膏线 / 顶角线', 'walls', '米', ['石膏线', 'PU 线条', '修补接缝', '同色涂刷'], '线条材料'),
    item('wall_moisture', '墙面防潮 / 防霉', 'walls', '平方米', ['防潮底漆', '防霉封闭', '背水面处理', '窗台密封'], '防潮防霉材料'),
    item('local_repair', '基层局部修补', 'walls', '平方米', ['局部铲除', '防潮底漆', '贴网格布', '找平腻子'], '基层修补材料', true),
    // 地面
    item('floor_protection', '木地板保护', 'floor', '平方米', ['原样保护', '成品保护垫', '局部修补'], '成品保护材料', true),
    item('tile_repair', '瓷砖修补', 'floor', '处', ['空鼓修补', '填缝', '釉面修补', '局部换砖'], '瓷砖修补材料'),
    item('tile_laying', '瓷砖铺贴', 'floor', '平方米', ['釉面砖', '仿古砖', '木纹砖', '薄贴'], '瓷砖'),
    item('grout', '美缝', 'floor', '平方米', ['环氧彩砂', '瓷缝剂', '防水美缝', '浅灰色', '深灰色'], '美缝材料'),
    item('skirting', '踢脚线', 'floor', '米', ['瓷砖踢脚线', '木质踢脚线', '更换破损段'], '踢脚线材料'),
    item('threshold_stone', '门槛石', 'floor', '块', ['天然石材', '人造石', '同色收口', '更换破损'], '门槛石'),
    // 门窗
    item('interior_door_renovation', '室内门翻新', 'doors', '扇', ['改色', '贴膜', '烤漆', '门套同色'], '门板改色材料'),
    item('door_replacement', '整门更换', 'doors', '扇', ['实木复合门', '免漆门', '烤漆门', '带门套'], '门扇'),
    item('door_frame', '门套 / 垭口', 'doors', '套', ['同色门套', '局部修补', '更换门套', '线条收口'], '门套材料'),
    item('door_lock_hardware', '门锁五金', 'doors', '套', ['静音锁', '执手锁', '合页更换', '门吸更换'], '门锁五金'),
    item('window_trim_repair', '窗框 / 窗台修补', 'doors', '处', ['密封胶', '窗台板更换', '框体修补', '打胶收边'], '窗框修补材料'),
    // 柜体与台面
    item('cabinet_door_renovation', '橱柜门板翻新', 'cabinets', '扇', ['改色', '贴膜', '更换门板', '同色门套'], '柜门翻新材料'),
    item('countertop_replace', '台面更换', 'cabinets', '米', ['石英石', '岩板', '不锈钢', '同色收口'], '台面材料'),
    item('cabinet_repair', '柜体修补', 'cabinets', '处', ['柜体加固', '封边修补', '更换门铰', '防潮处理'], '柜体修补材料'),
    item('cabinet_hardware', '柜门五金更换', 'cabinets', '套', ['阻尼铰链', '骑马抽', '拉手'], '柜门五金'),
    // 水电与设备
    item('switch_socket_replace', '开关插座更换', 'mep', '个', ['白色面板', '金色面板', '带 USB', '防水盖'], '开关插座'),
    item('light_replace', '灯具更换', 'mep', '套', ['吸顶灯', '筒灯', '线性灯', '同色灯罩'], '灯具'),
    item('bathroom_hardware', '卫浴五金更换', 'mep', '套', ['花洒', '毛巾架', '水龙头', '地漏'], '卫浴五金')
  ];

  // 模板只给出“演示范围 + 示例数量”；非官方模板的单价一律留空，由使用者以演示填写。
  var TEMPLATES = [
    {
      id: 'official', name: '保留木地板的客厅', badge: '官方样例', isOfficial: true,
      desc: '组委会 7 条模拟记录：32㎡ 墙面涂刷、3 项待核查、现场新增 3㎡ 基层局部修补。',
      scope: []
    },
    {
      id: 'bedroom', name: '卧室轻改', badge: '扩展模板', isOfficial: false,
      desc: '卧室墙顶面、木地板保护、室内门与开关灯具的轻改清单；数量为示例，单价待填。',
      scope: [
        { itemId: 'wall_paint', qty: 24, note: '卧室墙面 · 示例数量' },
        { itemId: 'ceiling_paint', qty: 24, note: '卧室顶面 · 示例数量' },
        { itemId: 'floor_protection', qty: 18, note: '保留木地板 · 示例数量' },
        { itemId: 'interior_door_renovation', qty: 1, note: '室内门 1 扇 · 示例数量' },
        { itemId: 'switch_socket_replace', qty: 4, note: '开关插座 · 示例数量' },
        { itemId: 'light_replace', qty: 1, note: '卧室灯具 · 示例数量' }
      ]
    },
    {
      id: 'kitchen', name: '厨房局部翻新', badge: '扩展模板', isOfficial: false,
      desc: '厨房墙顶面、瓷砖美缝、橱柜门板与台面的局部翻新清单；数量为示例，单价待填。',
      scope: [
        { itemId: 'wall_paint', qty: 18, note: '厨房墙面 · 示例数量' },
        { itemId: 'ceiling_paint', qty: 8, note: '厨房顶面 · 示例数量' },
        { itemId: 'tile_repair', qty: 2, note: '瓷砖修补 · 示例数量' },
        { itemId: 'grout', qty: 12, note: '美缝 · 示例数量' },
        { itemId: 'cabinet_door_renovation', qty: 6, note: '橱柜门板 · 示例数量' },
        { itemId: 'countertop_replace', qty: 3, note: '台面 · 示例数量' },
        { itemId: 'switch_socket_replace', qty: 4, note: '开关插座 · 示例数量' },
        { itemId: 'light_replace', qty: 2, note: '厨房灯具 · 示例数量' }
      ]
    },
    {
      id: 'bath', name: '卫生间干区翻新', badge: '扩展模板', isOfficial: false,
      desc: '卫生间干区防潮、瓷砖修补、美缝与五金更换；数量为示例，单价待填。',
      scope: [
        { itemId: 'wall_moisture', qty: 12, note: '干区墙面 · 示例数量' },
        { itemId: 'ceiling_paint', qty: 5, note: '干区顶面 · 示例数量' },
        { itemId: 'tile_repair', qty: 3, note: '瓷砖修补 · 示例数量' },
        { itemId: 'grout', qty: 10, note: '美缝 · 示例数量' },
        { itemId: 'bathroom_hardware', qty: 1, note: '卫浴五金 · 示例数量' },
        { itemId: 'switch_socket_replace', qty: 2, note: '开关插座 · 示例数量' },
        { itemId: 'light_replace', qty: 1, note: '灯具 · 示例数量' }
      ]
    },
    {
      id: 'rental', name: '出租房整屋轻改', badge: '扩展模板', isOfficial: false,
      desc: '出租房整屋墙顶面、门与开关灯具的轻改清单；数量为示例，单价待填。',
      scope: [
        { itemId: 'wall_paint', qty: 65, note: '整屋墙面 · 示例数量' },
        { itemId: 'ceiling_paint', qty: 40, note: '整屋顶面 · 示例数量' },
        { itemId: 'floor_protection', qty: 50, note: '成品保护 · 示例数量' },
        { itemId: 'interior_door_renovation', qty: 4, note: '室内门 · 示例数量' },
        { itemId: 'switch_socket_replace', qty: 10, note: '开关插座 · 示例数量' },
        { itemId: 'light_replace', qty: 5, note: '灯具 · 示例数量' },
        { itemId: 'skirting', qty: 30, note: '踢脚线 · 示例数量' },
        { itemId: 'local_repair', qty: 5, note: '局部修补 · 示例数量' }
      ]
    },
    {
      id: 'blank', name: '空白方案', badge: '自定义', isOfficial: false,
      desc: '从项目库自由添加，所有项目先以待核价进入；单价由演示填写。',
      scope: []
    }
  ];

  function byId(list) {
    var map = {};
    list.forEach(function (x) { map[x.id] = x; });
    return map;
  }

  B18.catalog = {
    COLOR_FAMILIES: COLOR_FAMILIES,
    COLORS: COLORS,
    COLOR_BY_ID: byId(COLORS),
    CATEGORIES: CATEGORIES,
    CATEGORY_BY_ID: byId(CATEGORIES),
    UNITS: UNITS,
    LIBRARY: LIBRARY,
    ITEM_BY_ID: byId(LIBRARY),
    TEMPLATES: TEMPLATES,
    TEMPLATE_BY_ID: byId(TEMPLATES)
  };
})();
