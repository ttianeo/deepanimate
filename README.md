# 波希米亚丑闻 · A Scandal in Bohemia

模型声明：Deepseek-v4-flash 正式版 ｜ 消耗 Token 101,327,256 ｜ 花费 ￥3.04

[对话记录](SESSION.md)

一个像素风格的 3D 舞台话剧。改编自柯南·道尔（A. Conan Doyle）的短篇小说《波希米亚丑闻》（story.txt），以「像素舞台剧」的形式呈现福尔摩斯与艾琳·艾德勒的经典对决。

![技术栈](https://img.shields.io/badge/Three.js-r160-000000) ![许可-音乐](https://img.shields.io/badge/Music-CC%20BY%203.0-green)

## 特性

- **4 幕话剧**：贝克街之夜 → 教堂婚礼与火警 → 布赖恩庄园的火警 → 那个女人，末尾附完整**谢幕**环节（全体演员登台鞠躬）
- **Three.js 3D 像素舞台**：红色绒布台口帷幕开合、聚光灯与光柱、说话者脚下光斑、低分辨率渲染 + 最近邻放大实现全局像素风
- **程序化像素美术**：12+ 个角色（福尔摩斯猎鹿帽烟斗、波希米亚国王面具/皇冠、艾琳羽饰帽等）与 3 张场景背景全部由代码逐像素绘制，零外部图片依赖
- **双语台词**：中 / 英即时切换（中文用开源像素字体 Fusion Pixel 12px，英文用 Press Start 2P），底部居中显示说话者与台词，旁白以〔〕样式呈现
- **动态演出效果**：说话者前移 + 受光提亮 + 柔和光晕、信笺覆盖层、火警烟雾粒子、角色倒地/起身/变装（马夫、牧师伪装）
- **配乐与音效**：6 首场景背景音乐（WebAudio 交叉淡入切换）+ 程序合成音效（幕布、马蹄、教堂钟、火警、人群、掌声等）

## 运行

项目为纯静态页面，无构建步骤。任选其一：

```bash
cd deepanimate
python3 -m http.server 8123
# 浏览器打开 http://127.0.0.1:8123/index.html
```

或任意静态服务器（`npx serve`、`php -S` 等）指向项目根目录即可。

> 无需联网：three.js、像素字体、音乐素材均已本地化。

## 操作

| 操作 | 说明 |
|---|---|
| 点击 / 空格 / 回车 | 推进台词、关闭信笺、点击幕间卡 |
| `R` 键 / 右上角「重播」 | 重新开始 |
| 右上角「中文 / EN」 | 语言即时切换 |
| 右上角「自动 ▶」 | 自动播放 |
| 右上角「音效 ▶」 | 开关背景音乐与音效 |

## 剧本（四幕）

| 幕 | 场景 | 剧情 |
|---|---|---|
| 第一幕 | 贝克街寓所（1888 年 3 月 20 日夜） | 华生来访；福尔摩斯精妙推断；神秘来函；面具客拜访并揭示国王身份，委托取回照片 |
| 第二幕 | 贝克街寓所（翌日午后） | 福尔摩斯扮马夫归来，讲述艾琳与戈弗雷·诺顿的教堂婚礼；布置「火警」计策并扮成牧师 |
| 第三幕 | 塞彭泰恩大街（黄昏） | 街头假斗殴，福尔摩斯「受伤」被抬入布赖恩庄园；华生掷发烟火箭高喊「着火啦！」；男装青年擦肩道晚安 |
| 第四幕 | 布赖恩庄园（次日清晨） | 艾琳已嫁给诺顿并乘火车离去；密室留下照片与致谢信；国王感叹「多么了不起的女人」；福尔摩斯取回照片——「那个女人」 |

## 目录结构

```
deepanimate/
├── index.html          页面骨架
├── css/style.css       像素风样式与台词 UI
├── js/
│   ├── play.js         剧本数据（4 幕台词，中英双语 + 舞台动作标记）
│   ├── sprites.js      程序化像素精灵（角色 / 背景 / 舞台纹理）
│   ├── stage.js        3D 舞台（帷幕 / 灯光 / 角色 / 粒子 / 像素化管线）
│   ├── audio.js        背景音乐管理器（懒加载 + 交叉淡入）
│   └── main.js         引擎（场景状态机 / 台词推进 / 音效合成 / 输入）
├── audio/              6 首场景音乐（Kevin MacLeod, CC-BY 3.0）
├── fonts/              本地字体（Press Start 2P、Fusion Pixel 12px 含 OFL 许可）
├── lib/three.min.js    Three.js r160（本地化）
└── story.txt           原著文本（剧本改编来源）
```

## 技术细节

- **像素化**：WebGL 以固定 270px 高度低分辨率渲染，CSS `image-rendering: pixelated` 放大到全屏，形成统一像素格
- **角色**：32×46（国王 32×52）低分辨率画布逐像素绘制 → `CanvasTexture` + `NearestFilter`，精灵公告板渲染；绘制后自动进行边缘受光增强（左缘提亮 / 右缘压暗）获得立体感
- **光影**：每角色一盏 `SpotLight`（真实照亮地板）+ 渐变光柱 mesh + 脚下光斑精灵；说话者受光提亮、其余角色压暗
- **音乐**：`fetch` + `decodeAudioData` + `BufferSource.loop`，场景切换时 1.1s 指数淡出 / 1.8s 淡入

## 版权声明

- 音乐：Kevin MacLeod (incompetech.com)，CC-BY 3.0 —— Mesmerize / Crypto / Anachronist / Dangerous / Bittersweet / Carefree
- 字体：Press Start 2P（SIL OFL）、Fusion Pixel Font 缝合怪像素字体（SIL OFL，见 `fonts/OFL-FusionPixel.txt`）
- 原著：Arthur Conan Doyle《A Scandal in Bohemia》（1891，公有领域）
- 其余代码与像素美术：本项目原创
