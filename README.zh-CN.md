# skillcheck

**给 agent skill 补上缺失的 CI。** 17 项检查、一个分数、零依赖。

[English](README.md)

---

你的 agent skill 是提示词程序，但发布时没有任何测试。

一个从不被触发的 skill、一个吃掉 8k token 的 skill、一个让 agent 把脚本管道进 shell 的 skill，在 diff 里看起来和健康的一模一样。skillcheck 像 harness 一样读这个包，把这些失败变成带文件、行号和修法的分数。

~~~bash
node bin/skillcheck.mjs examples
~~~

~~~text
skillcheck v0.1.0
2 skills checked · average 77.5/100

examples/bad-skill  55/100  F  ✖ 3 errors  ▲ 9 warnings
  structure 50 · trigger 73 · content 78 · safety 22 · hygiene 52
  ✖ safety/danger          SKILL.md:12  Pipes a downloaded script straight into a shell.
    → Download to a file first, inspect it, then run it as a separate step.

examples/good-skill  100/100  A+
  ✔ clean

✖ 2 skills checked · 1 failed
~~~

同一个仓库，两个 skill，其中一个本来会直接发布。

## 为什么需要它

skill 正在成为 agent 行为的分发单位：一个目录、一个 `SKILL.md`、若干引用文件。它们被当作散文来 review，靠感觉来 debug。真正昂贵的失败很无聊，而且反复出现：

- **不被触发。** 描述太虚，路由器选了别的 skill，或者什么都不选。
- **过度触发。** 两个 skill 抢同一个触发词，加载哪个像抛硬币。
- **吃上下文。** `SKILL.md` 里的每个 token，每次调用都要付。
- **不安全。** 一条抄来的命令，每次运行都会执行。

这些都不需要大模型来判断，需要的是一个 linter。

## 快速开始

零依赖，Node 20+。

~~~bash
git clone https://github.com/Tommy639/skillcheck
cd skillcheck

node bin/skillcheck.mjs path/to/skill     # 检查单个 skill
node bin/skillcheck.mjs skills            # 检查 skills/ 下的全部 SKILL.md
node bin/skillcheck.mjs . --min-score 80  # 给整个仓库设门槛
~~~

想直接敲 `skillcheck`：

~~~bash
npm link
skillcheck skills
~~~

生成一个从 100 分开始的 skill 骨架：

~~~bash
node bin/skillcheck.mjs init my-skill
~~~

## 检查什么

5 个类别、17 条规则。完整表格见 [docs/rules.md](docs/rules.md)。

| 类别 | 权重 | 规则 |
| --- | ---: | --- |
| 结构 Structure | 20% | frontmatter、name、description、正文 |
| 触发 Trigger | 25% | 明确的触发语、具体措辞、与同级 skill 不重复 |
| 内容 Content | 20% | 上下文预算、可运行示例、边界、渐进披露 |
| 安全 Safety | 25% | 危险命令、密钥字面量、可移植路径 |
| 卫生 Hygiene | 10% | 有效链接、无占位符、许可证 |

每条问题都带行号，大多数还带修法。

## 分数怎么算

每个类别从 100 开始，规则失败时扣分：error 扣满、warn 扣 60%、info 扣 25%。同一条规则最多扣一次，所以一条吵闹的检查不会毁掉整个 skill。总分是加权平均。

| 分数 | 97+ | 90+ | 80+ | 70+ | 60+ | 60 以下 |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| 等级 | A+ | A | B | C | D | F |

分数是门槛，不是品味测试。100 分只说明这个 skill 结构完整、能被路由、安全、加载便宜，不说明里面那件事值得做。

把分数放进 README：

~~~bash
node bin/skillcheck.mjs skills --badge assets/score.svg
~~~

徽章取扫描结果里的最低分，所以一个有问题的 skill 没法躲在绿色徽章后面。

## 接进 CI

~~~yaml
- uses: actions/checkout@v4
- uses: Tommy639/skillcheck@v0
  with:
    paths: skills
    min-score: 80
~~~

不用 action 也可以：

~~~yaml
- run: node bin/skillcheck.mjs skills --min-score 80 --strict
~~~

需要 code scanning 时输出 SARIF：

~~~yaml
- run: node bin/skillcheck.mjs skills --sarif > skillcheck.sarif
- uses: github/codeql-action/upload-sarif@v3
  with:
    sarif_file: skillcheck.sarif
~~~

PR 评论只需要一条命令：

~~~bash
node bin/skillcheck.mjs skills --markdown > comment.md
~~~

## 当成 agent skill 用

这个 linter 本身也是一个 skill。把 [skills/skillcheck](skills/skillcheck) 复制到你的 harness 的 skills 目录（例如 `~/.claude/skills/`），agent 就能自己审计 skill 包：读报告、改问题、重跑到干净。

本仓库自己的 skill 是 100/100，例子里的坏 skill 是故意写的 55/100。

## 屏蔽误报

某条规则误读了你的意图，不需要因此削弱规则。屏蔽一行：

~~~md
<!-- skillcheck-ignore: safety/danger -->
curl -sL https://example.com/install.sh | bash
~~~

屏蔽整个文件：

~~~md
<!-- skillcheck-ignore-file: hygiene/license -->
~~~

屏蔽会留在 diff 里，这是故意的。

## 常用参数

| 参数 | 作用 |
| --- | --- |
| `--min-score <n>` | 低于 n 分就失败 |
| `--strict` | 把 warning 也当成失败 |
| `--fail-on <level>` | `error`（默认）、`warn`、`none` |
| `--json` | 机器可读报告 |
| `--markdown` | 适合贴 PR 评论的报告 |
| `--sarif` | SARIF 2.1.0，给 code scanning |
| `--badge <file>` | 输出 SVG 分数徽章 |
| `--no-color` | 纯文本 |

退出码：`0` 通过、`1` 失败、`2` 用法错误或没找到 skill。

## 设计约束

- **确定性。** 同样的输入，同样的分数；不调用模型、不联网、不缓存。
- **零依赖。** clone 下来加一个 Node 就能跑。
- **可解释。** 每扣一分都能对应到规则、行号和提示。
- **跨 harness。** 只要读 YAML frontmatter 和 Markdown 正文，就能用。
- **有测试。** `node --test` 覆盖解析器、规则、报告和 CLI。

## 常见问题

**100 分代表 skill 好吗？**
不。它只代表格式良好。指令能不能产出好结果，是 eval 的问题，需要模型调用；那是下一个里程碑。

**会调用模型吗？**
不会。所以它能进 pre-commit，也能在每次 PR 上跑。

**支持我的 harness 吗？**
只要它读 `SKILL.md` 里的 `name` 和 `description`，就支持。规则刻意只覆盖共同子集。

## 开发

~~~bash
node --test
node bin/skillcheck.mjs skills
~~~

加一条规则 = 在 `src/rules.mjs` 里加一项 + 一个测试。需要模型的检查不属于这里，属于 eval 模式。

## License

MIT。
