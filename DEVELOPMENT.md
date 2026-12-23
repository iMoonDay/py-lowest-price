# 开发指南

## 从源码构建

安装 Node.js 24 和 npm，在项目根目录运行以下命令。

```powershell
npm ci
npm run build
```

按 [README 的安装步骤](README.md#安装) 加载生成的 `dist` 文件夹。修改源码后重新构建并重载扩展。

## 测试和打包

```powershell
npm test
npm run package
npm run check:browser
```

`npm run package` 会重新构建并在项目根目录生成 `py-lowest-price.zip`。浏览器测试用 Playwright 和独立临时 Edge 配置文件回放模拟报价，不登录实际账号。可通过 `BROWSER` 和 `BROWSER_PATH` 指定其他 Chromium 程序。

## 发布新版本

将 `package.json`、`package-lock.json` 和 `public/manifest.json` 中的项目版本号同步更新并提交到 `main`。在该提交上创建并推送带说明的版本标签，例如下次发布 1.3.2 时运行以下命令。

```powershell
git tag -a v1.3.2 -m "在这里填写本次更新说明"
git push origin v1.3.2
```

[发布工作流](https://github.com/iMoonDay/py-lowest-price/actions/workflows/release.yml) 会校验标签和版本号，运行单元测试、构建打包和 Edge 浏览器测试。全部通过后，工作流会创建 GitHub Release，使用标签说明作为更新日志，并附上 `py-lowest-price.zip`。单独推送分支不会触发发布。
