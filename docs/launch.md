# 发布工具包：skillcheck

> 先说结论：没有项目能保证「必定火」。能保证的只有两件事：解决真问题，以及把第一次接触的摩擦降到零。下面按这两件事排。

## 定位

一句话（EN）：**The missing CI for agent skills.** 17 checks, one score, zero dependencies.

一句话（中文）：**给 agent skill 补上缺失的 CI。** 17 项检查、一个分数、零依赖。

按顺序说三个卖点：

1. **确定性**：不调用模型、不联网，毫秒级，能进 pre-commit 和每个 PR。
2. **可执行**：不是打分玩具，error 会让 CI 红，SARIF 直接进 code scanning。
3. **零门槛**：clone + node 就能跑，没有 npm install。

## 30 秒演示脚本

1. 打开 `examples/bad-skill/SKILL.md`，指出三处：描述只有 16 字符、没有示例、`curl | bash`。
2. 跑 `node bin/skillcheck.mjs examples` → `55/100 F`，每条都带行号和修法。
3. 按建议改三处：描述加 "Use when..."、加一个示例块、删掉管道安装。
4. 再跑 → `100/100 A+`。
5. 结尾：把徽章贴进 README。

录屏不超过 40 秒；前 3 秒必须出现红色的 55/F。

## 首发文案

### Show HN

Title: `Show HN: Skillcheck – a linter and score for agent skills`（58 字符）

Body:

~~~text
Agent skills are prompt programs, and they ship without tests.

skillcheck reads a SKILL.md the way a harness does: does the description
actually trigger, is the body within its token budget, are there dangerous
commands, does every relative link resolve. It is 17 deterministic checks,
one weighted score, a CI gate, SARIF output and a badge. No model calls,
no network, no dependencies.

It lints this repo's own skill at 100/100 and a deliberately bad example
at 55/100. The point is not the number: it is that the failure modes are
boring, repeatable, and currently invisible in review.

I would like to hear which checks are wrong for your skills. Rules are
easy to add, and false positives are the fastest way to kill a linter.
~~~

### X / Twitter

~~~text
Agent skills ship without tests.

skillcheck reads your SKILL.md like a harness: trigger wording, token
budget, unsafe commands, broken links. 17 checks -> one score -> a CI gate.
Zero deps.

node bin/skillcheck.mjs skills

Own skill: 100/100. Deliberately bad example: 55/100.
~~~

### Reddit

r/ClaudeAI、r/AI_Agents、r/LocalLLaMA 都可以，但先读版规，用「我做了个东西，想要反馈」的语气，不要用「快来看」。发完守一天评论区。

~~~text
I kept shipping skills that never got picked by the router, so I wrote a
linter for the artifact instead of the output: frontmatter, trigger cues,
token budget, dangerous commands, broken links. 17 checks, weighted score,
runs offline in milliseconds.

It is deliberately not an eval tool. Evals need model calls; this is the
cheap gate you can run on every PR. Feedback on the rules is welcome.
~~~

### 中文渠道

V2EX「分享创造」、即刻、小红书、少数派 Matrix。

标题示例：**你的 Claude Skill 可能根本没被触发过**

~~~text
Agent skill 是提示词程序，但发布时没有测试。

skillcheck 像 harness 一样读 SKILL.md：描述能不能触发、正文是否超预算、
有没有危险命令、相对链接是否有效。17 项检查 → 一个加权分数 → CI 门禁。
不调用模型、不联网、零依赖。

本仓库自己的 skill 100/100，故意写坏的例子 55/100。
~~~

小红书做成图文：第一张 55/F 的截图，第二张三条修复建议，第三张 100/A+，第四张命令。

## 首 72 小时清单

- [ ] GitHub topics：`agent-skills`、`claude-code`、`ai-agents`、`linter`、`developer-tools`
- [ ] 社交预览图 1280×640：左边 55/F，右边 100/A+
- [ ] 置顶 issue：征集真实 skill 仓库，免费帮接入 CI
- [ ] 发布后 6 小时内回复所有评论；24 小时内发 v0.1.1，修被指出最多的问题
- [ ] 给 10 个公开的 skill 仓库提 PR，只加一个 workflow 文件
- [ ] 记录前 20 个用户的使用场景，决定 v0.2 做 eval 还是 conflict matrix

## 传播素材

- 一张对比图：bad 55/F vs good 100/A+。
- 一句可引用的话：**A skill that never triggers looks exactly like a good one in a diff.**
- 一个真实案例：拿知名开源项目的 skill 跑一遍并公开分数（只用公开仓库，注明版本）。

## 什么会让它失败（提前面对）

1. **只有规则、没有 eval。** 用户会问「100 分又怎样」。路线图里的 eval 必须真的做，否则三个月后会被 eval 框架顺手覆盖。
2. **规则主观。** 误报一次，用户就加 ignore，然后再也不看。每条规则都要有测试和可解释的扣分。
3. **没有生态。** 单机 linter 很容易被复制。护城河是规则库、真实 skill 语料和 CI 集成，不是代码本身。
4. **发布即完结。** 没有后续版本，star 不会自己涨。

## 判断是否真的有用

别看 star。看：

- 3 个外部仓库把它接进 CI
- 2 个外部 PR（新规则或误报修复）
- 1 个用户在 issue 里贴出自己的分数
- 有人在别的项目 README 里贴了徽章

这些比 500 star 更能说明问题。

## 发布前最后检查

- [ ] `node --test` 全绿，CI 绿
- [ ] README 首屏 10 秒能看懂
- [ ] `action.yml` 在一个真实仓库跑通
- [ ] LICENSE 就位
- [ ] 替换 README 与 @@action.yml@@ 示例里的 @@your-org@@
- [ ] 仓库名可用：`skillcheck`（若被占，备选 `skillcheck-cli` / `skill-lint`）
