# 序战转场无字像素漫画 · 导演分镜与生图提示词

> 承接：序战维多利亚女王号巨炮摧毁玩家试验车 → 小煤球从残骸钻出、举白旗低头走出红白横杠退场门、画面渐黑。  
> 衔接：`SA.Story.playOpeningComic(done)` 播完全部画面后直接进入车间空蓝图界面（`£00000`，库存四件散件：`track` / `boiler_s` / `helmet` / `mg_s`）。  
> 核心红线：**全程严格无字**（无对白、无旁白、无字幕、无拟声词、无数字、海报也绝对不能出现任何字母或汉字）；**绝不提前出现已经拼好的小车**（四件零件必须始终处于散落/未拼装状态）。

---

## Gemini 高清修复提示词

本段用于修复[游戏现用五格原图](../img/opening-comic/road-home.png)。上传原图后单独复制下方提示词。后面的历史分镜不用于此次修复。

> 请对我上传的五格竖版像素漫画做保真高清修复。输出一张 1872 × 3360 的无损 PNG，保持整幅原稿的长宽比和坐标，原画中每个位置按两倍映射。保留五格的顺序、构图、黑色分隔线及其宽度比例。不要补边、裁剪、扩画或重新排版。
>
> 只修复已有轮廓与纹理。清理压缩噪点，让煤球的眼睛、蓝围巾、猫的耳朵、黄铜铆钉、履带、机枪细管和建筑窗格的像素边缘清楚。保留雨夜的反光、清晨的雾和工坊的暖光，不要把雾误当成模糊。保持原有像素块、色阶和深色描边。不要平滑涂抹、加锐化白边、改变表情或补画新细节。
>
> 从上到下逐格核对雨夜竞技场、废料场入口、猫与分散的四件零件、载货小车与蛋糕海报、工坊蓝图与零件。人物和物件的数量、位置、大小、朝向全部不变。全图无文字、无气泡、无水印，海报也不加字。不能可靠恢复的部分保留原有像素形状。

修复图五格的纵向像素区间依次为 [0, 698)、[706, 1328)、[1336, 1988)、[2030, 2674)、[2684, 3360)。游戏会按整图高度等比例裁切。保留原图，先对比修复效果再替换。

## 一、导演视觉总纲（全套 5 镜统一规范）

- **总张数与画幅**：**5 张 16:9 横幅像素插画**（基准分辨率 `480×270` 整数倍放大，输出建议 `1920×1080` 或 `1280×720` 最近邻硬边像素感，无模糊抗锯齿）。
- **像素美术风格**：延续《蒸汽竞技场》本体风格——19 世纪维多利亚蒸汽朋克像素画，干净清晰的深棕黑外描边（`#140c0a`），色块分明、无写实光影涂抹、无现代霓虹。
- **主角形象锁定（所有镜头 100% 一致）**：
  - 炭黑/深蓝灰圆滚滚的小煤球人（`#232a34`～`#343f4e`），**没有嘴巴**，仅靠一对超大圆白眼与黑色瞳孔、头顶一根翘起/垂落的小呆毛、脖子上系着一条打补丁的褪色小蓝围巾、以及圆滚滚的小黑手脚传递情绪。
- **四件起步散件外观锁定（第 3 镜与第 5 镜一致，且彼此分离、不可组装）**：
  1. **生锈履带底盘 (`track`)**：一段短小的黄铜色双轮钢履带，带锈斑与干泥。
  2. **小型竖式锅炉 (`boiler_s`)**：矮胖的铆钉黄铜铁皮圆筒炉，带烟囱管与熄灭的炉门。
  3. **头盔式驾驶舱 (`helmet`)**：带玻璃观察窗的小型方圆黄铜驾驶舱罩。
  4. **小型车载机枪 (`mg_s`)**：带小黄铜弹鼓与细枪管的轻型机枪散件。
- **色彩情绪曲线（从绝望冷夜到燃起希望的暖灯）**：
  1. 镜 1：冷蓝黑夜雨 + 远处刺眼金红竞技场灯光（惨败、破产）
  2. 镜 2：铅灰冷蓝晨雾（离城、孤身落魄）
  3. 镜 3：破云斜射的第一缕微暖金光 + 乡野草绿与锈褐（意外发现散件）
  4. 镜 4：明朗天光 + 华丽金红皇家海报高光 + 小煤球眼底亮金星芒（转机、斗志重燃）
  5. 镜 5：温馨琥珀煤油灯 + 车间深蓝工程图纸与白粉笔（亲手造车、无缝切入车间）
- **通用负向提示词（所有镜头必带）**：
  `text, letters, words, typography, numbers, speech bubble, caption, watermark, signature, logo text, readable poster text, assembled vehicle, completed tank, complete car, mouth on soot sprite, photorealistic, 3D render, blurry, anti-aliased gradients, anime girl, modern city`

---

## 二、五镜逐格分镜与生图提示词

### 第 1 镜：后门空囊（惨败与破产）
- **建议停留时长**：`3.2 秒`（黑幕淡入 `0.5s`）
- **镜头与构图**：中远景。画面右后方是灯火辉煌、挂满红白条纹帐篷与彩旗的维多利亚巨型圆形竞技场外墙，探照灯光柱打向夜空，隐约飘出欢呼庆典的氛围；前景左侧是一盏昏暗孤零零的铁艺煤气路灯下，湿漉漉的鹅卵石后巷。主角小煤球站在路灯暗影边缘，双手把一只瘪瘪的棕色布钱包口朝下使劲抖动——里面一分钱也没有，只掉出一颗弯掉的生锈小螺丝和一小团灰尘；地上斜放着刚才折断/沾泥的小白旗。
- **传达情绪**：刚才万众沸腾的荣耀与自己彻底无关；人车两空、身无分文的冰冷反差。
- **详细生图提示词（English Prompt）**：
  > 16:9 retro pixel art comic panel in Victorian steampunk style, crisp hard pixel edges, dark #140c0a outlines, no text anywhere. Night scene in a damp cobblestone alley outside the grand Victorian steam arena. In the distant right background, the brightly lit stadium stands, red-and-white carnival tents, flags, and warm floodlights glow against a deep blue night sky with a full moon. In the dim left foreground under a lonely flickering gas streetlamp, a tiny round dark-blue-gray soot sprite character with NO mouth, huge expressive sad droopy white eyes, a single drooping cowlick hair on top of its head, and a patched faded blue scarf turns an empty tattered brown coin pouch upside down and shakes it—no coins come out, only a single bent rusty screw and a tiny puff of dust fall to the wet cobblestones. A crumpled small white surrender flag on a stick lies on the ground beside its feet. Cold moody blue-gray palette contrasting with distant warm stadium lights, emotional silence, crisp pixel art illustration.

---

### 第 2 镜：雾路出城（离场与孤寂）
- **建议停留时长**：`2.8 秒`
- **镜头与构图**：大远景横幅。从左向右的乡间泥泞土路。画面左后方远处，是被灰蓝工业浓雾笼罩的伦敦烟囱群、大摩天轮与巨型竞技场模糊剪影；越往右，景色过渡为开阔安静的绿丘、矮木栅栏、枯草与一两头远处的羊。小煤球背着一小卷打补丁的瘪包袱，垂着头、呆毛耷拉着，在宽阔的泥路正中显得无比渺小，一步步往右侧乡野走去。
- **传达情绪**：把繁华和惨败甩在身后，从零开始的孤单旅途，同时在视觉上为后续“乡野牧场”做好地理铺垫。
- **详细生图提示词（English Prompt）**：
  > 16:9 retro pixel art comic panel in Victorian steampunk style, crisp hard pixel edges, dark #140c0a outlines, no text anywhere. Wide scenic shot at cold gray-blue dawn. On the far left horizon, a misty silhouette of Victorian London's factory chimneys, Ferris wheel, and grand arena fades into fog. A muddy country dirt road stretches from left to right into quiet rolling green hills, wooden pasture fences, and distant grazing sheep under pale overcast skies. Walking alone along the wide muddy path toward the right is a tiny round dark-blue-gray soot sprite with NO mouth, tired downcast big white eyes, a drooping cowlick, and a patched faded blue scarf, carrying a small deflated cloth bundle over its shoulder. Emphasize huge open sky and small lonely figure, muted misty blue-gray transitioning gently toward earthy green on the right, authentic game pixel art style.

---

### 第 3 镜：荒草拾零（发现四件散落旧零件）
- **建议停留时长**：`3.4 秒`
- **镜头与构图**：中景。乡野木栅栏外的荒草坡与一座半旧红砖谷仓角落。云层裂开一道缝，一束斜斜的暖金色晨光正好打在路边杂草和破木板堆上。小煤球刚走到左侧停住脚步，身子微微前倾，原本垂着的大眼睛忽然瞪圆、充满好奇地盯着前方——在泥土和荒草里**彼此分开散落着四件沾满铁锈与枯草的旧黄铜零件**（严格未拼装！）：
  1. 中下泥地里半埋着一段生锈的**小型双轮履带底盘**；
  2. 左侧碎木旁歪倒着一台矮胖的**竖式小锅炉**；
  3. 杂草丛里扣着一只带小玻璃窗的**头盔式驾驶舱**；
  4. 右侧破麻布边露出一挺带小弹鼓的**小型车载机枪**。
- **传达情绪**：绝境里的一点意外之喜——虽然全都是破铜烂铁，却刚好凑齐了一辆车最基本的“四样家当”。
- **详细生图提示词（English Prompt）**：
  > 16:9 retro pixel art comic panel in Victorian steampunk style, crisp hard pixel edges, dark #140c0a outlines, no text anywhere, NO assembled vehicle. Countryside roadside beside a rustic wooden fence and weathered red-brick barn. A warm golden sunbeam breaks through morning clouds, illuminating a patch of tall weeds and scrap planks on the right. Standing on the left, a tiny round dark-blue-gray soot sprite with NO mouth, patched blue scarf, and single cowlick stops mid-step, leaning forward with wide curious white eyes. Scattered SEPARATELY on the ground in the grass—completely disassembled and rusty—are exactly four weathered brass-and-iron mechanical parts: (1) a short rusty two-wheel caterpillar track chassis half-buried in dirt, (2) a small vertical cylindrical steam boiler tilted on its side, (3) a compact brass boxy helmet-style cockpit pod with a tiny glass window resting in weeds, and (4) a small brass vehicle machine gun with a tiny drum magazine peeking out from a torn burlap cloth. Keep all four parts clearly separated and unassembled, warm hopeful morning light on rusty brass and green grass.

---

### 第 4 镜：无字庆生海报（转机降临，眼神点亮！）
- **建议停留时长**：`3.6 秒`（情绪高潮拍点，建议给足阅读图形和感受眼神变化的时间）
- **镜头与构图**：近景过肩 / 双焦构图。画面右侧是一根粗糙的乡野木栅栏柱，上面用两颗铜钉歪斜钉着一张华丽而略带风吹卷角的**全图形皇家庆生大赛海报（严格零文字、零字母、零数字！）**。海报画幅清晰可读的纯视觉图标自上而下排布：
  - 顶部：闪亮的**维多利亚皇家金冠** + 一座插满燃亮小蜡烛的**三层庆生大蛋糕**；
  - 中部：两门交叉卡隆炮叠在金色大齿轮上的**蒸汽竞技场徽章**，两侧配飘扬彩带；
  - 底部：一座**光芒四射的冠军大金杯、溢出成堆的亮闪闪金币**，以及远处阴影里一座巍峨的**维多利亚女王号剪影**。
  画面左下前景，小煤球凑到海报前仰头凝望——大圆眼睛睁到最大，漆黑的眸子里清晰映出两颗闪亮的金色星芒，头顶呆毛激动地笔直翘起，小蓝围巾在晨风里轻轻飘动！
- **传达情绪**：全片最高光的顿悟瞬间——女王要办庆生大赛、奖杯和金币近在眼前、重返大竞技场的机会就在脚下！
- **详细生图提示词（English Prompt）**：
  > 16:9 retro pixel art comic panel in Victorian steampunk style, crisp hard pixel edges, dark #140c0a outlines, STRICTLY NO TEXT, NO LETTERS, NO NUMBERS anywhere including on the poster. Dramatic close-up over-the-shoulder shot in bright morning countryside light. On the right, nailed to a weathered wooden fence post with two brass tacks and curling slightly in the breeze, is an ornate Victorian royal tournament poster using PURELY ICONIC GRAPHICS with zero writing: at the top of the poster is a gleaming golden royal crown above a festive three-tier birthday cake with lit candles; in the center is a brass gear emblem with two crossed cannons and celebration ribbons; at the bottom is a sparkling golden trophy cup overflowing with shining gold coins beneath a tiny dark silhouette of a giant fortress tank. In the lower-left foreground, the tiny round dark-blue-gray soot sprite (NO mouth, patched faded blue scarf) stares up closely at the poster—its huge white eyes wide open with bright golden sparkles/stars reflected in its pupils, its single cowlick standing straight up with excitement, scarf fluttering in the breeze. High-contrast warm gold glow on the poster and sprite's eyes, joyful turning-point emotion.

---

### 第 5 镜：蓝图落笔（亲手造车，无缝衔接车间！）
- **建议停留时长**：`3.2 秒`（末尾 `0.6s` 暖光淡黑/交叉叠化，直接进入游戏车间！）
- **镜头与构图**：室内暖光中景，构图和色调精准呼应游戏车间的深蓝工程蓝图界面。一间简陋的乡野木棚里，一盏挂着的暖黄煤油灯洒下温馨光晕。画面正中是一张宽大的木工作台，上面铺着一张与游戏车间同款色调（`#1e3447`）的**深蓝色空白工程图纸**，桌角放着一把木尺和一块白粉笔。工作台一旁的木地板/角落里，整齐摆着已经擦去大半泥土、泛出微弱黄铜光泽、但**仍然各自独立未组装的四件零件**（生锈履带底盘、竖式小锅炉、头盔驾驶舱、小车载机枪）。小煤球踮着脚趴在工作台边，一只小黑手举起白粉笔正准备往空白蓝图上画下第一条轮廓线，眼睛弯成充满干劲与期待的月牙亮弧！
- **传达情绪**：不再是别人的豪华试验车，而是我亲手从零拼起的第一辆小破车——下一秒画面直接化入游戏车间蓝图，玩家握住鼠标/手指接管粉笔，开始真正拼装！
- **详细生图提示词（English Prompt）**：
  > 16:9 retro pixel art comic panel in Victorian steampunk style, crisp hard pixel edges, dark #140c0a outlines, no text anywhere, NO assembled vehicle. Cozy warm interior of a humble rustic wooden shed lit by a hanging amber oil lantern. Dominating the center is a sturdy wooden workbench spread with a blank deep Prussian-blue engineering blueprint sheet (#1e3447), a wooden ruler, and a small box of chalk—visually matching the game's workshop screen. Resting neatly on the floor and bench side to the right, wiped cleaner so dull brass glints through the rust—but STILL COMPLETELY SEPARATE AND UNASSEMBLED—are the four salvaged parts: a short caterpillar track chassis, a small vertical steam boiler, a compact helmet cockpit pod, and a small machine gun. Leaning eagerly on tiptoes at the edge of the blueprint desk, the tiny round dark-blue-gray soot sprite (NO mouth, patched blue scarf, perky upright cowlick) holds a piece of white chalk up toward the blank blueprint, its big eyes curved into determined happy arcs, ready to build from scratch. Warm lantern amber light against deep blueprint blue, inviting and heartfelt transition into gameplay.

---

## 三、播放节奏与程序接入

1. **画面与时长**　五格依次停留 3.0、2.8、3.4、3.6、3.2 秒，共 16 秒。翻页淡入 260 毫秒，系统要求减少动态效果时直接切换。
2. **玩家操作**　点击画面、按空格或回车翻到下一格。按 Esc 跳过整段。最后一格结束后进入车间，散件由序战结算发放一次。
3. **声音配合建议（可选，不强求首版）**：
   - 镜 1：远处模糊的看台余韵 + 细微雨声 + 一声干脆的小螺丝落地脆响；
   - 镜 2：晨风与泥地慢脚步声；
   - 镜 3：一声轻柔的金属碰撞/鸟鸣；
   - 镜 4：纸张迎风猎猎声 + 一小段明亮俏皮的铜管/八音盒起音；
   - 镜 5：煤油灯微弱暖声 + 粉笔落纸轻擦声，无缝接车间环境音。
4. **已接入资源**　[五格原画](../img/opening-comic/road-home.png)为一张 936 × 1680 像素的长图。`SA.Story.playOpeningComic(done)` 按各格的分界绘制。图片缺失或加载超过 8 秒时进入车间。
