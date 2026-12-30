# Daily

<p align="center">
  <img src="./build/icon.svg" alt="Daily app icon" width="128" height="128" />
</p>

Daily 是一款为日常生活工作准备的本地优先小应用。

它从一个简单的待办清单开始，但慢慢长出了更多和“每天”有关的东西：今天要做什么、哪件事已经完成、某一天发生了什么、那天的心情有没有被记下来。

它不追求复杂，也不想变成另一个让人有压力的效率工具。Daily 更像一个安静的小角落，帮你把每天轻轻放好。

## 功能

- 按日期管理待办事项
- 普通未完成任务会在跨日后自动顺延，完成后才可删除
- 支持日历视图，查看不同日期的安排
- 支持日记记录，把每天的想法留下来
- 支持重复任务 / 批量安排
- 支持批量任务提醒时间
- 支持开机自启动和后台提醒
- 支持 GitHub 私有仓库同步
- 支持 GitHub Pages / PWA 的简易手机端使用方式
- 本地优先保存，断网或未开 VPN 时也可以继续记录
- 桌面卡片：默认沉在桌面层当小组件，被办公窗口自然盖住；点卡片主体打开「今天」详情，详情窗会开在卡片所在的那块屏；拖动改按顶部头像那一条。想一直盯着就打开「卡片浮在最上层」，托盘菜单里也能随时切
- 可以设置头像和昵称，换人用也不需要改代码
- 工时账本：按当天实际在岗时间估算收益、统计加班、管理调休券、按周 / 月 / 年算性价比
- 摸鱼指数：勾完成时记下这件事真实的耗时（1 分、1 小时都行），按耗时累加成摸鱼时间
- 周报集成：调用本机已有的周报脚本，生成后在应用里读总结和按项目的 commit 列表
- 设置按「基础设置 / 外观风格 / 数据备份 / GitHub 同步 / 周报设置 / 调休设置」分组，点目录进入对应子页
- 外观风格可在「设置 → 外观风格」里切换：薄荷轻快（默认）、静雅原生、奶油手账、糖果果冻、液态玻璃，点一下即时生效并随 `work.json` 一起保存/同步

## 工时、加班与摸鱼

这一套是以「17:00 下班、19:00 起算加班」为前提设计的，规则都写在「设置 → 基础设置」里，随时可改。

**收益估算**

```text
时薪 = 月薪 ÷ 21.75 ÷ 8
今日已赚 = 净在岗分钟 ÷ 60 × 时薪 + 加班分钟 ÷ 60 × 时薪 × 1.5
```

净在岗时间不扣午休，直到你过了午休结束时间（默认 13:00）才一次性扣掉午休分钟数。所以上午看到的数字不会被午休提前压低。

**加班**

平时不用打卡下班，到下班时间工时自动封顶，按整班算。只有真加班了才需要点一下「记加班」：如果这时已经过了加班起算时间，超出下班时间的那部分会自动记一条加班。也可以在账本页「补记」手动录入。

**调休**

加班时长进池子变成调休券，有效期默认 90 天（可在「设置 → 调休设置」修改），从加班当天算，过期作废。用调休时按先到期先用的顺序扣减，账本里每张券都会显示还剩几天，快过期的会标出来。

**摸鱼指数**

这里的任务默认都是跟工作无关的私事，所以「在上班时间做完一件私事」就等于摸了一段鱼。摸鱼按真实耗时记，不按件数摊：勾完成时会弹出一行 `1分钟 / 30分钟 / 1小时 / 自定义`，点一下就把耗时记在这条任务上。

```text
摸鱼分  = 当天已完成任务的耗时之和（不超过净在岗分钟）
摸鱼指数 = 摸鱼分 ÷ (净在岗分钟 + 加班分钟 × 0.5) × 100   （上限 100）
```

- 全 app 的时间统一用中文单位：45分钟、1小时、1.5小时。
- 只统计当天已完成的任务；未完成的会在跨日时顺延到第二天，完成后才开始计入。
- 吃药这种 1 分钟的事就点 1分钟，做表情包这种大件就点 1小时，互不干扰。重复任务第一次选好后就固定这个时长，后续不再弹选择框。
- 点已完成任务后面的耗时（如 `1分钟`）可以改，改完立刻重算指数。
- 没选过耗时的老任务按「默认私事时长」算（设置 → 工时与工资，默认 1分钟）。
- 分母里加班按一半权重算，因为加班时的摸鱼对产出的伤害更小；加班不会增加摸鱼分，所以加班越多指数越被摊薄。
- 净在岗不足 30 分钟时指数按 0 处理，避免刚上班就显示一个夸张的数字。
- 指数分档会显示一个标签，从「装忙中」一路到「带薪养老」，只当乐子看，不影响任何计算。

**性价比（周 / 月 / 年）**

账本页的性价比卡片可以在「周 / 月 / 年」之间切换，三个周期用同一套算法，只是合同工时和对应薪资不同：

```text
合同工时：周 40h（5 天） / 月 174h（21.75 天） / 年 2088h
周期薪资：月薪 ÷ 21.75 × 5 / 月薪 / 月薪 × 12
在岗时薪  = 周期薪资 ÷ (合同工时 + 加班小时)
摸鱼修正  = 周期薪资 ÷ (合同工时 + 加班小时 − 摸鱼小时)
性价比分  = 摸鱼修正 ÷ 在岗时薪 × 100
```

因为薪资在分子分母里会约掉，三个周期的名义时薪是同一个数（¥69 左右），差别只在分母里累计了多少加班和摸鱼。

- 柱状图跟着周期走：周＝7 天、月＝5 周、年＝12 个月，统计的是加班小时
- 周期内的加班、摸鱼都按日期落在区间里取，跨期不会重复计
- 分数高于 100 说明摸回来的时间比加班压下去的多，低于 100 说明被加班按住了

所有摸鱼数据只在本机计算，不参与 GitHub 同步。

## 周报

周报不是重新实现一遍，而是复用项目内的脚本：

```text
scripts/weekly-report/generate-weekly-report.sh
```

脚本随 App 打包在 `Contents/Resources/weekly-report/`。应用做三件事：调用脚本采集并生成周报、读取写进 Obsidian 的 `周报/YYYY-Www.md`、把 Markdown 解析成「一句话总结 + 按项目的 commit 列表」，也可以按设定时间每周自动生成（「设置 → 周报设置」里开启定时）。它不会改任何业务仓库。

第一次使用需要准备三样东西：

1. **填写采集配置**：「设置 → 周报设置 → 采集项目配置」→「打开配置文件」，编辑 `~/Library/Application Support/daily/weekly-config.json`：
   ```json
   {
     "authors": ["your@email.com", "你的名字"],
     "reportDir": "/Users/you/vault/周报",
     "projects": {
       "项目名": "/Users/you/code/project"
     }
   }
   ```
   根目录有 `.git` 就只采它，没有就自动递归找子仓库。
2. **填写 API Key**：「设置 → 周报设置 → 周报 AI Key」保存 WorkBuddy Code CN / CodeBuddy 中国版的 `CODEBUDDY_API_KEY`（仅存本机 `ai-key`，权限 600，不参与同步）。AI 总结由本机的 `buddycn` CLI（CodeBuddy CN）调用，需要已安装该应用；另外需系统具备 `jq`、`python3`、`git`。
3. **按需改 AI 提示词**：「设置 → 周报设置 → AI 提示词」可查看、编辑或恢复默认，对应 `~/Library/Application Support/daily/weekly-prompt.txt`。模板里的 `{{PROJECTS}}`、`{{SINCE}}`、`{{UNTIL}}`、`{{COMMITS}}` 会自动替换为项目对照表、日期和 commit 记录；commit 记录的 Conventional Commits 前缀（`feat`、`fix`、`refactor`、`chore` 等）会被解析成 `[change type]` 标在每条前面，默认提示词按类型决定措辞（例如 `fix` → 「修复了 xxx」）。写法不同只需改「写作要求」部分，周报页展示需保留「N、项目名：内容」的每行格式。升级时若你没有改过提示词，会自动跟随新的默认版本；改过的会保留你的版本，可在「恢复默认」里取回新版。
4. **点「生成本周」或开启定时**：采集原始数据、AI 缓存与日志都在 `~/Library/Application Support/daily/weekly-reports/`，定时配置在 `weekly-schedule.json`。


## 数据存储

Daily 是 local-first 的应用。macOS 桌面端数据会保存在本机：

```text
~/Library/Application Support/daily/tasks.json
~/Library/Application Support/daily/diaries.json
~/Library/Application Support/daily/work.json
~/Library/Application Support/daily/profile.json
~/Library/Application Support/daily/widget-state.json
~/Library/Application Support/daily/weekly-config.json
~/Library/Application Support/daily/weekly-prompt.txt
~/Library/Application Support/daily/weekly-schedule.json
~/Library/Application Support/daily/ai-key
```

`work.json` 存工时设置、每天的打卡与摸鱼记录、加班和调休使用情况；`profile.json` 存头像和昵称；`widget-state.json` 只存桌面卡片被拖到屏幕的哪个位置。

头像上传后会先在本地裁成 256×256 的方形小图再保存，不会把原图整个塞进来，一般在 20KB 上下。这张图只存在本机，不参与 GitHub 同步。

桌面端也可以在“设置 → 数据备份”中导出单个 JSON 备份文件，或通过“导入备份”恢复任务、重复规则、功能设置和日记。备份文件不包含 GitHub Token。

浏览器 / 手机 PWA 端会先保存在当前设备的浏览器本地存储中。开启 GitHub 同步后，应用会把任务和日记同步到你指定的私有仓库路径，例如：

```text
daily-data/tasks.json
daily-data/diaries.json
daily-data/work.json
```

重复任务会以规则形式保存。已经过期的批量生成任务不会长期堆在 `tasks.json` 里，避免文件越来越大。

## GitHub 同步

GitHub 同步适合个人使用，需要你准备一个私有数据仓库和一个 fine-grained token。

推荐设置：

```text
Owner: 你的 GitHub 用户名
Repo: daily-data
Branch: main
Path: daily-data
Token: fine-grained token
```

Token 权限建议只给数据仓库：

```text
Repository access: Only selected repositories
Repository permissions:
  Contents: Read and write
```

同步策略：

- 没有网络或没开 VPN 时，内容会先写入本机
- 打开 VPN 后可以在设置页点击“立即同步”
- 手机端和桌面端会按每条任务、每篇日记的更新时间合并
- 不同日期的日记会互相保留
- 同一天日记如果两端都修改，最后修改的一端生效
- 删除也会记录删除时间，避免旧数据在另一端复活

设置页里还有“自动同步”开关。手机端建议关闭自动同步，等需要时打开 VPN 后手动同步；桌面端如果网络稳定，可以开启自动同步。

## 手机端简易方案

当前手机端采用 GitHub Pages + PWA 的轻量方案：

1. 发布项目到 GitHub Pages
2. 用 iPhone Safari 打开：

```text
https://erin-mm.github.io/daily/
```

3. 分享按钮 -> 添加到主屏幕
4. 以后从主屏幕打开 Daily

注意：GitHub Pages 和 GitHub API 在部分网络环境下可能需要 VPN。PWA 已缓存后可以离线打开和记录，但同步到 GitHub 仍然需要能访问 `api.github.com`。

## 开发

```bash
source ~/.nvm/nvm.sh
nvm use 23
npm run dev
```

## 构建

普通构建：

```bash
npm run build
```

macOS 安装包：

```bash
npm run dist:mac
```

GitHub Pages 构建：

```bash
GITHUB_PAGES=true npm run build
```

## 发布

当前版本：

```text
0.1.5
```

`v0.1.5` 主要更新：

- 修复 GitHub 同步重试仍可能读取旧 SHA 的问题
- GitHub 文件读取强制禁用缓存并增加冲突退避次数
- 调整冲突重试顺序，在等待后再获取最新 SHA
- 阻止桌面应用同时运行多个实例
