# QoderKit

默认使用系统 Git。启动时若无法运行 `git --version`，添加、刷新市场和安装独立仓库插件会自动通过 HTTPS 下载公开 GitHub 仓库，无需额外安装解压工具。支持 `owner/repo`、GitHub HTTPS 地址和 `#分支或标签`。本地目录始终可用。

归档模式需要 Node.js 18+ 和对 `codeload.github.com` 的访问。单个仓库限制为压缩后 64 MiB、解压后 256 MiB、20,000 个归档条目，不支持链接或特殊文件。缺少显式版本号时使用仓库提交哈希前 12 位。私有仓库、其他 Git 平台请使用 Git。已检测到 Git 时，拉取失败会直接报告错误。

运行 `npm run check` 和 `npm run smoke` 验证。冒烟测试使用临时配置目录和模拟 GitHub 响应。打包时需将 `command-metadata.mjs`、`github.mjs` 与 `server.mjs` 一起分发。
