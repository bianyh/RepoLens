<div align="center">
  <a href="https://bianyh.github.io/RepoLens/?lang=zh"><img width="56" height="56" src="assets/icon.svg" alt=""></a>
  <h1>RepoLens</h1>
  <p><strong>改动这个文件会影响谁？沿着每一跳，直接看到引用它的那行源码。</strong></p>
  <p><a href="https://bianyh.github.io/RepoLens/?lang=zh"><strong>▶ 直接体验</strong></a>　·　<a href="https://github.com/bianyh/RepoLens/archive/refs/heads/main.zip">下载源码</a>　·　<a href="https://bianyh.github.io/AgentTown/gallery/?lang=zh">项目馆</a>　·　<a href="README.md">English</a></p>
  <a href="https://bianyh.github.io/RepoLens/?lang=zh"><img src="demo.gif" width="100%" alt="RepoLens · 使用示例数据的实际运行画面"></a>
</div>

## 半分钟追踪一次改动

1. [打开示例](https://bianyh.github.io/RepoLens/?lang=zh)，点击**环路**。示例代码里 `store.ts` 与 `events.ts` 有一处真实的循环引用。
2. 在**追踪**中点击任意一条边上的行号。源码阅读器会高亮对应的导入语句。
3. 切换至**影响范围**，点一处 **2 跳**，即可看到另一个文件如何间接依赖当前模块。改代码前可以逐个核对引用位置。

也可以[用 RepoCinema 试试](https://bianyh.github.io/RepoLens/?lang=zh&repo=bianyh/RepoCinema)，在弹窗中确认获取目录与文件。把 `?repo=owner/name` 换成自己的仓库，就能在 README 放置相同的快捷入口。

| 你想知道什么 | 从这里开始 |
| --- | --- |
| 新项目先读哪里？ | 阅读路线会优先推荐潜在入口、高复用文件和循环依赖。 |
| 函数定义在哪里？ | 按 `/` 搜索路径或符号，到**符号**查看定义，切换到**调用**追踪调用方及每一处对应源码。 |
| 两个模块为何有关联？ | **找路径**用广度优先搜索计算最短路径，支持正向、反向和忽略方向。 |
| 如何把结论给队友看？ | 保存 PNG，导出当前可见文件的 Mermaid 图，或生成整个已载入项目的 Markdown 报告。 |

拖动平移，切到 **3D** 拖动旋转，按住 Shift 平移。用 **+**、**−** 和 **0** 缩放与复位。箭头从引用方指向被引用文件。

## 跟踪一次跨文件调用

[查看 `open → parse`](https://bianyh.github.io/RepoLens/?lang=zh&tour=calls)。第一步显示 `workspace.ts` 里的调用位置，第二步显示这个名字的导入来源，最后一步打开声明。点击**定位定义**还能看到测试文件中的另一个调用方。

- **调用**视图绘制文件间直接调用，**符号**面板也包含同一文件内的调用。点击定义右侧的次数，可筛选调用方、逐条查看源码或下载 Markdown 报告。没有已解析调用的文件仍可能有导入依赖。
- 支持直接名称、导入别名、命名空间调用、JSX 组件、构造器、部分 CommonJS 写法和具名转导出，以及 Python 函数、类和简单模块别名。遇到无法唯一匹配的绑定、重新赋值或解析警告时会跳过相关项。
- 这里显示静态分析推测的调用。动态分派、装饰器、回调、条件导出及运行时重新绑定可能改变实际结果。调用索引上限为 15 万条记录或 160 万步解析操作。有截断时会在**覆盖范围**注明。

## 分析能力与边界

| 输入 | 静态分析方式 |
| --- | --- |
| JS、TS、JSX、TSX | Babel 解析字面量导入、再导出、`require`、动态导入与类型引用。支持常见 tsconfig 别名和本地包入口。 |
| Python | Lezer 解析导入、类和函数，按已载入路径匹配包与相对引用。 |
| Go、Rust | 通过静态模式识别 Go 本地模块包、Rust `mod` 与常见 `use` 路径。 |
| HTML、CSS | 识别本地脚本、链接、内嵌页面和样式表导入。 |

循环组使用强连通分量算法，也识别自引用。可达范围包含类型导入，用于预估潜在影响。动态分发、条件编译、计算生成的路径和一些别名可能影响实际结果。建议同时查看**覆盖范围**和未解析依赖。入口文件为推测结果。

- **目录与 ZIP** 只在浏览器内存中处理，不执行项目代码。请选择可信来源。最多处理 3,000 个匹配文件、共 40 MB、单文件 1 MB。跳过隐藏目录、常用依赖和构建目录。
- **GitHub 地址**会向 GitHub 读取公开仓库默认分支的目录，确认后从其原始文件服务读取最多 120 个文件或 12 MB。缺失文件与不完整的目录会影响结果。
- **画布**最多显示 160 个节点与 2,000 条边。分析覆盖全部已载入文件，上限为 15 万条不重复的边。大项目可以通过搜索定位。报告可能包含私有路径与标识符，分享前请检查。

## 本地运行

解压 ZIP 后在项目目录中运行内置启动器，需要 Node.js 22 或更新版本。它只在本机回环地址提供应用文件，无需安装 npm 依赖。 也可以运行 `node tools/portable.cjs` 生成独立的 `RepoLens.html`，双击即可使用。内置演示和本地导入支持离线运行。 读取 GitHub 公开数据需要联网。 大项目建议使用本地服务版以便启用后台解析线程。

```sh
node tools/serve.cjs
```

访问 [127.0.0.1:8084](http://127.0.0.1:8084/?lang=zh). 按 **?** 查看帮助，顶部可以切换中英文。

## 在代码审查中使用

内置解析器可以直接由 Node 调用，不需要安装依赖。路径相对于项目根目录。

```sh
node tools/lens.cjs ../my-project > architecture.md
node tools/lens.cjs ../my-project --impact src/store.ts
node tools/lens.cjs ../my-project --calls src/main.ts
node tools/lens.cjs ../my-project --callers src/core/parse.ts parse
node tools/lens.cjs ../my-project --path src/main.ts src/store.ts
node tools/lens.cjs ../my-project --mermaid > graph.mmd
node tools/lens.cjs ../my-project --json > graph.json
node tools/lens.cjs ../my-project --fail-on-cycles
```

`--fail-on-cycles` 发现循环时退出码为 2，输入报错时为 1。命令行 Mermaid 默认包含连接最多的 120 个文件。JSON 包含文件、符号与引用的元数据。

<details><summary>从源码重新打包内置解析器（可选）</summary>

```sh
npm install --no-save --package-lock=false esbuild@0.28.2 @babel/parser@7.29.21 @lezer/python@1.1.22 @lezer/common@1.5.7 @lezer/lr@1.4.14 @lezer/highlight@1.2.5 jsonc-parser@3.3.1
node tools/parsers.cjs
```

</details>

## 测试与贡献

测试需要 Node.js 22 或更新版本。浏览器测试使用 Playwright Core，默认选择 Chromium。可设置 `BROWSER=firefox` 或 `BROWSER=webkit` 选择其他内核，用 `BROWSER_PATH` 指向对应的 Playwright 浏览器。

```sh
node --test tests/*.test.cjs
npm install --no-save --package-lock=false playwright-core
CHROME=/path/to/chromium node tests/browser.cjs
```

欢迎提交可复现的问题。请提供虚构的最小示例、浏览器版本和预期行为，避免将真实私密文件上传到 Issue 或 PR。

## 许可证

[MIT](LICENSE) · 通过 Fontsource 获取的本地字体 · [jetbrains-mono](assets/jetbrains-mono-LICENSE.txt) · [space-grotesk](assets/space-grotesk-LICENSE.txt)

[fflate 0.8.4](vendor/fflate-LICENSE.txt) · [Babel Parser](vendor/babel-parser-LICENSE.txt) · [Lezer Python](vendor/lezer-python-LICENSE.txt) · [common](vendor/lezer-common-LICENSE.txt) · [lr](vendor/lezer-lr-LICENSE.txt) · [highlight](vendor/lezer-highlight-LICENSE.txt) · [JSONC Parser](vendor/jsonc-parser-LICENSE.txt)
