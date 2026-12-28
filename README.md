# 学学中秋月饼

用于 Milky Way Idle 的 Tampermonkey 用户脚本。公开发布文件是 `dist/mooncake.user.js`；Greasy Fork 从该文件同步版本。

## 2.0.001 更新备注

- 强化计算按各行动的配装读取腰带和符石，计入探索家手套、腰带威力和符石速度。节用取最高一条，只减少普通保护材料的预计消耗。配装缺少符石数据时显示警示。
- 「装装糕手」支持自选手套、腰带、强化等级和每颗符石的词条与等级。强化器、手套、腰带和披风的类型与等级合并显示。
- 修正精炼装备的白板成本取价，减少强化结算时当前队列图标的闪烁。
- 新建买卖挂牌时可快捷调价。在「设置中心 → 市场显示」自定义调价序列，默认 `/2,-10,-5,+5,+10,*2`。加减按档位，乘除按当前填写的单价。
- 修复部分行情缺失时「5d 时均量」显示为空的问题。卡片直接显示数值，悬停可查看估算说明。市场价格区间关闭时也能查看最近买卖记录。
- 补全新物品的中英文名称，减少页面刷新、挂单时长查询和强化报价的重复计算。
- 移除「严禁自杀」和「炼金戒赌」功能。

## 使用说明

实装按游戏发给强化行动的公会速度加成计算节奏神龛。在「装装糕手」中可选跟随游戏、0 级关闭或手动等级，每级加速 0.5%。「已读取装备信息」显示实际计入的等级、加成与来源。社区强化增益单独设置。运行 `pnpm test:guild-shrine` 可核对增益变化、角色切换及强化耗时和工时费。

在「设置中心 → 市场显示」末尾打开「市场快捷调价」，在「调价序列」中编辑按钮。默认值为 `/2,-10,-5,+5,+10,*2`，用中文或英文逗号分隔，最多 12 个按钮，按填写顺序显示。比如填入 `-3,+3,*1.5` 就只保留三个按钮。回车或离开输入框时保存，清空可恢复默认，旧版的六个数值会自动转换。加减支持 1–1000 个整数档位，乘除支持 1.01–1000 倍，最多两位小数。

新建购买或出售挂牌时，快捷按钮单独排在原生单价控件下方、工时费上方，空间不足时自动换行。加减按游戏价格阶梯逐档计算，乘除按当前填写的单价计算后对齐最近档位。按钮只修改单价。

## 本地开发

运行 `pnpm test:market-rules` 检查调价档位、边界和倍数。运行 `node scripts/test-order-modal-scope.mjs --serve` 可在本地模拟买卖挂牌、连续调价、切换设置及工时刷新。

在「已读取装备信息」里展开「游戏配装」可核对各行动的腰带、符石速度和节用。强化速度与专业速度相加后受腰带威力加成。节用取最高一条，只减少普通保护材料的期望消耗。装装糕手可独立配置手套、腰带和每颗符石。

运行 `pnpm test:talisman-economics` 核对配装切换、符石词条、节用和工时费。可用 `node scripts/test-talisman-economics.mjs <游戏静态数据 JSON 路径>` 复算。运行 `pnpm test:refined-base-cost` 核对精炼前普通件的取价。普通件按「现成」所选盘口与自制成本取低价，碎片等耗材按「自制」顺序取价。固定消耗的一件装备不享受工匠茶减耗。

运行 `node scripts/benchmark-navigation-warehouse.mjs --baseline=624a444 --benchmark` 可对照 1.6.265 的配方跳转和背包分区结果。脚本检查物品顺序、重复物品、隐藏分区、折叠计数和图标位置，再交替测量七轮取中位数。配方计时包含查找和生成跳转目标，索引已建立。背包计时覆盖分区和布局计算。两项均不含网络或浏览器绘制。

运行 `node scripts/benchmark-market-pricing.mjs --baseline=624a444 --metrics` 可对照不同报价和路线。运行 `node scripts/test-document-mutation-scheduling.mjs --serve --benchmark`，在浏览器打开命令输出的本机地址并运行检查，可对照不同规模的页面变化。

1. 安装 Node.js 20 或更新版本。
2. 运行 `corepack pnpm install`。
3. 修改 `src/mooncake.js`，并在 `src/header.js` 中递增 `@version`。
4. 运行 `pnpm build`，生成 `dist/mooncake.user.js`。
5. 运行 `pnpm check`，确认已提交的发布文件与源码一致。

`dist/mooncake.user.js` 必须提交到 `main`。其大小会在构建时校验，避免超过 Greasy Fork 的 2 MiB 发布上限。

背包相关检查可运行 `pnpm test:warehouse-native-queue`、`pnpm test:warehouse-queue`、`pnpm test:warehouse-tabs`、`pnpm test:warehouse-performance` 和 `pnpm test:warehouse-relayout`。
性能调度检查运行 `pnpm test:performance-scheduling`：验证相同强化参数的并发预热共享、部分重叠任务、超时和 Worker 失败后的回退，以及计算数值不变；同时检查挂牌页面变化的合并判断、隐藏时暂停显示任务和恢复时使用最新数据。后台 WebSocket、交易记录与行情缓存继续更新。
运行 `pnpm test:enhancement-cache`，逐项核对 1.6.265 的普通强化、精确等级、不同起始等级和所有保护等级结果。另用解析公式验证精确 +1，并检查角色属性、价格、速度和缓存上限。
运行 `pnpm benchmark:enhancement-cache --baseline=624a444` 比较三轮固定数据的求解次数、总技能读取次数和耗时。可加 `--output=<JSON 路径>` 保存结果。该测试只测计算逻辑，旧版对照用的 mathjs 由开发依赖提供。

行情依赖检查运行 `pnpm test:market-pricing-dependencies`，对照已发布版本完整失效后的计算结果，覆盖三种路线目标、递归制作、备用保护材料、镜子、精炼、缺报价恢复、缓存回收和扣扣目标筛选。单物品行情只失效依赖该报价的成本与路线；未建立完整依赖时保守刷新，公开行情整体替换和配置变化仍完整刷新。连续局部刷新合并影响物品，订单时长继续独立刷新。依赖记录限 256 个，路线和成本缓存保留各自容量上限。

行情固定样本对照运行 `pnpm benchmark:market-pricing --baseline=4f73d9a --output=<JSON 路径>`，记录 12 次报价更新下的候选重建、路线选择、配方计算和三轮耗时中位数；该结果不包含实际游戏渲染。挂牌、汇总、时长与嵌套弹窗的 `--serve` 页面另测局部刷新、后到更新、完整刷新优先和未知依赖回退；检查等待实际渲染帧后断言 DOM，适用于后台浏览器页签。

角色增量检查运行 `pnpm test:character-state`；固定状态样本对照运行 `pnpm benchmark:character-state --output=<JSON 路径>`，可加 `--baseline-file=<源码文件>` 比较分批检查点。完整消息直接维护技能、装备、库存和行动状态；经验和普通库存变化复用强化计算签名。初始化、缺失字段、周期校验及角色恢复保留全量读取，旧角色或没有角色标识的原生快照不能覆盖当前消息流。快照跳过相同内容，经验快照合并到两秒内写入，离开页面时补存。

页面分派检查运行 `pnpm test:document-scheduling --serve`。共享观察器复用同批 DOM 变化的分类，市场模块在批内共享根节点发现；直接用户操作和后续帧重新读取当前 DOM。未知模块保留原通知，导航、设置面板、嵌套市场及移除事件仍通知相关入口。仓库和保护助手继续保留必要的局部兼容判断。

运行 `pnpm test:probability-queue` 和 `pnpm test:probability-consumers` 检查共享预热、交互优先、历史任务调度、错误恢复、缓存回收和过期结果丢弃。主线程和 Worker 共用求解器，普通与精确等级可共享一次求解。Worker 每批最多八项。回退时每轮最多求解一次，使用 MessageChannel 或定时器让出主线程。页面隐藏时暂停尚未分派的任务。

运行 `pnpm test:probability-browser`，在浏览器中比较同步计算、真实 Worker 和不可用回退，核对计算结果、主线程求解次数、长任务和定时器间隔。测试覆盖两种物品等级、+1 至 +20，耗时包含异步调度等待。加 `--baseline=624a444` 可复测 1.6.265。
浏览器交互检查使用 `pnpm test:warehouse-scroll <游戏官方 main.*.chunk.js 的本地路径>`，打开输出的本地地址，运行布局和队列交互检查。该页面提取官方物品组件，使用测试数据和操作回调，不连接游戏账号。React 开发依赖仅用于此测试页面，发布脚本复用游戏已加载的组件和渲染器。

库存空格回归检查使用 `pnpm test:warehouse-visibility <游戏官方 main.*.chunk.js 的本地路径>`，覆盖连续强化、库存排序、分区归属与恢复原生布局；加 `--baseline=HEAD` 可与已提交版本对照。

库存整页空白回归检查使用 `pnpm test:inventory-tab-isolation`，在输出的本地地址运行页面切换和挂载等待检查；覆盖“包子”与库存、装备、技能的往返切换，以及内部分类页签的状态保留。加 `--baseline=HEAD` 可复现旧版误隐藏嵌套面板的问题。

挂牌弹窗检查运行 `node scripts/test-order-modal-scope.mjs --serve`，打开输出地址后点击“运行弹窗检查”；覆盖嵌套市场、异步表单、改价、关闭重开，以及材料弹窗延迟显示、复用、图标更新和行情到达时的最优兑换提示。检查使用正式兑换计算与提示代码，同时验证隐藏或关闭时清理、无重复更新和不提交挂牌。加 `--baseline=HEAD` 可用已提交版本进行对照，测试不连接游戏账号。

交易卡片布局检查运行 `pnpm test:market-card-layout`，打开输出地址并点击检查按钮；覆盖装备与材料、买/卖列开关、长数值、浮动卡片与窗口边界。可调整浏览器宽度检查窄屏滚动。

要与之前的源码对比，可把下面的 `old/mooncake.js` 换成保存的旧版主源码路径。三个测试都在本地运行，检查计算结果后再比较耗时。计时只覆盖相应函数，不包含游戏渲染和网络等待。

```sh
pnpm benchmark:listing-time --baseline-file=old/mooncake.js
pnpm benchmark:market-history --baseline-file=old/mooncake.js
pnpm benchmark:market-pricing --baseline-file=old/mooncake.js --metrics
```

材料的「5d 时均量」以最新行情为截止时间，完整时按 120 小时计算。若缺少 1–6 小时且有成交，按实际覆盖小时数计算，卡片直接显示数值。零成交小时计入分母，缺失或无效的记录不计入。缺少更多数据或记录不全且未观察到成交时显示「—」。悬停可查看估算说明、覆盖情况和截止时间。旧算法缓存会失效，不完整数据缓存 30 秒。运行 `pnpm test:market-volume-rate` 验证计算与缓存，可加 `--live --item=/items/kraken_fang` 核对克拉肯之牙的公开行情。

「最近成交价」按角色、物品和强化等级显示最近实际成交的买卖价。可交易区间关闭时显示在物品上方，重新开启后回到区间文字前。运行 `node scripts/test-market-personal-trade-history.mjs --serve` 可检查两种布局及切换效果。

挂单时长恢复检查运行 `pnpm test:market-listing-age --serve`，在输出地址点击检查按钮；覆盖整块市场挂载、隐藏面板切换、弹出市场优先、物品/等级复用、缺数据占位、窄屏、开关与观察器回收。使用正式刷新和列渲染代码及固定测试挂单，不连接游戏账号；加 `--baseline=HEAD` 可与已提交版本对照。

地下城材料显示“最优兑换”时，图片与文字共用发光边框，按“临界值 ≤ 价格 / 由【接替材料】取代”提示降价后的变化，鼠标悬停可看完整说明。提示限制在挂牌弹窗内；临界值是失去最优的最高有效挂牌价，并列仍算最优，保护之镜上限不参与此临界值计算。比较依据为市场买一，其他材料没有收购报价时显示缺少报价。运行 `pnpm test:dungeon-token-guide` 检查兑换比例、并列和价格档位；加 `--serve` 可验证弹窗显示和报价更新。

## 设置导出与导入

在“设置中心”顶部的“设置迁移”中点击“导出设置”，保存 JSON 文件；在另一台设备点击“导入设置”，选择该文件并确认覆盖。导入成功后页面会自动刷新。

文件包含插件开关、工时与路线偏好、快捷按钮、收藏方案、虚拟配置和背包分区。分区按原角色恢复，文件中没有的其他角色分区保留；交易记录、行情缓存、游戏登录信息及其他插件数据不参与迁移。导入文件先经过格式与内容校验，保存失败时回滚本次改动。

运行 `pnpm test:settings-transfer` 检查跨设备覆盖、数据范围及失败回滚；加 `--serve` 可在本地浏览器验证文件下载、导入确认和布局。

设置中心布局检查运行 `pnpm test:settings-layout --serve`，在本地页面调整手机、平板与桌面宽度，检查开关、快捷等级输入框、下拉选择和工时分档的边界与操作。页面复用正式样式和控件，只使用测试数据，不连接游戏账号。

## 发布到 Greasy Fork

脚本 ID 为 `570078`，现有的 `@downloadURL` 与 `@updateURL` 必须保持 Greasy Fork 地址不变。

在 Greasy Fork 脚本管理页面的“源代码同步”中配置以下地址：

```text
https://raw.githubusercontent.com/baozhi-nice/mooncake-userscript/main/dist/mooncake.user.js
```

随后在 GitHub 仓库的 Webhook 设置中，使用 Greasy Fork “Webhook 信息”页面生成的 Payload URL 和 Secret，选择 `application/json` 与 Push events。每次推送到 `main` 后，Greasy Fork 会同步新的发布文件。
