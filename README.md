# 全自动大学生心理健康

智慧树《大学生心理健康》课程播放助手。每 5 秒检查页面，看到平台的完成标记就切换到下一个未完成视频。随堂弹题默认选第一项，然后续播。

## Windows 快速开始

1. 在 [GitHub Releases](https://github.com/xiaoyuzhao201-ops/auto-college-mental-health/releases) 下载 `windows-x64.zip` 发行包，完整解压到本机文件夹。
2. 在常用浏览器登录智慧树，从学堂打开《大学生心理健康》的**视频学习页**。复制地址栏里的完整链接，链接应包含 `studyvideoh5.zhihuishu.com/stuStudy` 和 `recruitAndCourseId`。
3. 双击解压文件夹里的 `start-windows.cmd`，把链接粘贴到命令窗口后按回车。发行包自带 Node.js 和 Playwright，首次启动会联网下载 Chromium。
4. 在脚本新开的 Chromium 窗口登录智慧树，等课程目录加载。脚本从该窗口当前选中的视频开始，已完成的视频会直接跳过。
5. 出现验证码时，在该窗口手动完成。脚本会自动继续检查。要停止，关闭脚本的浏览器窗口，或回到命令窗口按 `Ctrl+C`。

发行包目标为 **Windows 11 x64**。首次下载 Chromium 可能需要几分钟。后续运行会使用同一个浏览器资料目录，登录失效时重新登录即可。

## 运行范围与常见问题

- 适配已有 78 段视频、4 项平时测试的课程目录。页面加载不全时，等目录出现再看命令窗口的状态。
- 随堂弹题选第一项，不校验正确性。平时测试只读目录的完成标记，计分测验请在平台上处理。
- 平台提示进度提交失败时，按页面提示点「返回学堂」。脚本会尝试重新打开保存的课程链接。
- 想更换链接时，在解压目录打开终端并运行 `.\start-windows.cmd --change-course`。只查看完成数量时，运行 `.\start-windows.cmd --check`。
- 课程链接和登录资料保存在本机 `%LOCALAPPDATA%\AutoCollegeMentalHealth`。分享时请发送发行 ZIP，浏览器资料可能包含你的登录状态。

## 从源码运行与打包

安装 Node.js 24 后，在项目目录运行以下命令。macOS 和 Windows 可共用这份源码。

```sh
npm ci
npm start
```

安装 Python 3.11 或以上版本后，可生成带 Windows x64 Node.js 的便携 ZIP。脚本会校验 Node.js 官方归档的 SHA-256，输出文件在 `dist/`。

```sh
python scripts/build-windows.py
```

项目源代码采用 [MIT 许可证](LICENSE)。发行包保留 Node.js 和 Playwright 的原始许可证与声明。Chromium 由 Playwright 首次按需下载。
