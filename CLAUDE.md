# CLAUDE.md

@AGENTS.md

以上为本项目的完整协作规则（开发与命盘分析）。以下只补充 Claude 专用的操作约定；两者冲突时以 AGENTS.md 和用户本次指令为准。

## 沟通

- 用中文回复；用户中英混写，技术名词与命令可保留英文。
- 开始任务时先说明本次属于方向一（开发）还是方向二（分析），分析任务再写明对象 `<名字>`、体系（紫微／八字）与目标时间。
- 分析报告：开头一段总体判断，正文评价详细直接（好坏都写透），不反复强调证据局限或流派分歧；紫微、八字都覆盖本命、大限／大运、流年、流月；结尾附依据文件。

## 常用命令

- 测试：`npm test`；额外的合成生命周期抽检：`node scripts/audit-ziwei-lifecycle.js`
- 本地网页：`npm start`（或双击 `打开星命图.command`）→ http://127.0.0.1:4317/ ，可排盘并阅读 `output/<名字>/分析/` 下的报告。
- 新增人物（紫微全量导出）：`node bin/ziwei-json.js --date YYYY-MM-DD --time HH:mm --gender male|female --latitude <纬度> --longitude <经度> --time-zone <IANA> --ziwei-output batch --name <名字>`
- 八字（本命与大运、流年、流月）：`node bin/ziwei-json.js --system bazi --name <名字> --gender male|female --date … --time … --latitude … --longitude … --time-zone …`，写入 `output/<名字>/本命/八字.json` 与 `八字/运限.json`；本命盘已存在且一致时保留，运限已存在时拒绝覆盖。新人物先导出紫微，再导出八字。
- 八字规则与典籍原文在 `docs/references/bazi/`，分析时先查本地。
- 目标目录已存在时 batch 会拒绝写入；不要为了重跑而删除已有导出，先询问用户。
- batch 需要在目标目录建硬链接并删除临时文件；在不允许删除的环境中，先用 `--output-dir` 导出到仓库外的临时目录，再整体复制到 `output/<名字>/`。
- 缺少出生日期、时间、经纬度、时区或（紫微所需的）性别时先向用户确认，不从姓名或文件推断。

## 运行环境

- 仓库在 iCloud 同步目录中，很多文件（含 `node_modules/`、`output/` 下的 JSON）可能只有云端占位：`cat` 报 "Resource deadlock avoided" 时改为先下载/暂存再读，不要判定文件损坏。
- 设备端 `npm` 可能无法联网；需要依赖时可在别处 `npm ci` 后把 `node_modules` 打包带入，而不是修改 `package.json`。

## Skills

- 开发任务按 AGENTS.md 使用 `ponytail`（默认 `full`）；纯命盘分析不使用。
- 其他 skill 仅在任务确实需要时加载。

## Git 与隐私

- 未经用户要求不 commit、不 push。提交前用 `git diff --cached` 和待推送历史核对，确认没有个人命盘、生辰或分析内容。
- 本文件与 AGENTS.md 会随仓库公开，不得写入任何真实人物的姓名、生辰、出生地或命盘结论。
