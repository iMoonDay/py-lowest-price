# PY Lowest Price · PY 最低价

在 Steam 商店和愿望单里查看 SteamPY 国区 CDKey 和代购价格。每个版本各显示一笔 CDKey 价格和一笔代购参考价。

## 下载安装

支持 Chrome 和 Edge 120 及以上版本。直接安装发布包无需 Node.js。Steam 内置浏览器需要支持 Manifest V3。

1. 用有仓库访问权限的 GitHub 账号打开 [最新 Release](https://github.com/iMoonDay/py-lowest-price/releases/latest)，在 **Assets** 下下载 [py-lowest-price.zip](https://github.com/iMoonDay/py-lowest-price/releases/latest/download/py-lowest-price.zip)。GitHub 的 **Source code** 和 **Code → Download ZIP** 只包含源码，需要自行构建。
2. 将安装包解压到一个长期保留的文件夹，例如 `D:\Extensions\py-lowest-price`。
3. 打开 `chrome://extensions/` 或 `edge://extensions/`，启用「开发者模式」。
4. 点击「加载已解压的扩展程序」，选择直接包含 `manifest.json` 的文件夹。刷新 Steam 商店或愿望单页面即可使用。

**更新时**将新版安装包解压覆盖到原文件夹，在扩展管理页点击该扩展的重新加载按钮，再刷新 Steam 页面。使用期间请保留这个文件夹。

## 使用

- 商店页会自动查价。愿望单中点卡片右侧的「点击查询」查看报价，空间不足时查价栏会移到卡片下方。当天查过的游戏刷新页面后会自动恢复，可以直接切换版本。
- 点击报价条左侧的 **SteamPY**（窄屏为 **PY**）打开设置。开启「隐藏代购」后，商店和愿望单都只查 CDKey。
- Token 选填。点设置里的「获取」打开 SteamPY 官网。Steam 客户端会调用系统默认浏览器，Chrome 和 Edge 会打开新窗口。两个浏览器的登录状态相互独立，使用 Token 查价时以手填 Token 对应的账号为准。粘贴后点「保存」或按回车，再点 ↻ 查当前版本。设置中只显示「已保存」或「已失效」，可粘贴新值替换，也可点「清除」恢复网页查价。
- 首次查询会先等待自动查 CDKey 有货最低价，避免公开价短暂闪现。最低价查询失败时回退到公开价，查到后小圈变成绿勾，代购一直使用公开报价。
- 点 SteamPY 右侧的 ↻ 刷新当前版本。刷新时保留已查到的 CDKey 价格，查询失败时可悬停查看上次查询时间，确认缺货会显示「缺货」。查询中刷新图标和 CDKey 旁的小圈都会转动。系统开启减少动态效果时，图标改用颜色提示。
- 自动查完仍是空圈时，可以点空圈打开临时窗口手动查价。如需登录，请在 SteamPY 官网完成。绿勾只表示已经查到有货价，想再查一次请点 ↻。
- 鼠标悬停在报价金额上时显示下划线，点击金额即可进入对应商品页。渠道名、折扣、缺货和暂无报价均为纯文本。Steam 客户端通过 `steam://openurl_external/` 在默认浏览器打开，普通浏览器直接打开新标签。
- 最低有效报价只有低于同版本 Steam 国区折后价时才标绿。Steam 价格未知时，仍标绿当前显示的最低有效报价，省略差价信息。
- 悬停在金额上可查看报价类型和查询时间。已知 Steam 售价时，还会显示该售价及节省的金额和比例、同价提示或贵出的金额。参考价不高于 1 元且 Steam 价至少 10 元或未知时标注「异常低价」，保留原值，不标绿也不计算节省金额。实际金额以购买时为准。
- 只给未收录的本体显示提示，未收录的其他版本、DLC 和捆绑包会隐藏。优先按标题匹配本体，标题语言不一致时使用首个普通套餐。

## 后台查价

填入 Token 后，扩展优先通过 SteamPY 的 `listSale` 接口查 CDKey 有货最低价，成功时无需加载 SteamPY 网页。未填写、Token 失效或接口请求失败时自动改用网页查价。若接口明确返回登录失效，设置里会提示更新，并暂停使用该 Token。

Token 仅保存在当前浏览器的扩展本地存储中，不跨设备同步。扩展不会自动读取登录凭据，仅向 `https://steampy.com/xboot/steamKeySale/listSale` 发送手填的 Token。请勿在共用设备上保存。

网页查价时，Edge 和 Chrome 先尝试隐藏页面，如果网站要求重新登录或无法加载，再尝试打开一个不抢焦点的后台标签页。查完后自动关闭，用户主动切换到的页面会保留。Steam 内置浏览器只使用隐藏页面，失败后不会自动开窗。Steam 和系统浏览器的登录状态通常独立。

报价和偏好保存在扩展本地存储中。公开参考价和愿望单版本信息按设备本地时间在次日 0 点失效。CDKey 有货最低价和已确认的缺货结果从查询时起缓存 10 分钟，跨零点仍按实际时长计算。刷新网页会复用有效缓存，点击 ↻ 可跳过缓存。查询失败不会覆盖成功记录。

参考价来自 SteamPY 的 `getGame`，按 AppID、类型和 SubID 或 BundleID 查询。接口一次返回 `keyPrice` 和 `daiPrice`，隐藏代购时只处理和缓存 CDKey 报价。`getGame` 和 `listSale` 请求间隔至少 500 毫秒，公开查价连续三次失败后暂停一分钟。后台查 CDKey 逐个版本进行，每种方式最多等待 15 秒。按单价升序查找国区人民币有货的挂单，遇到有货的首个有效页就停止。

## 从源码构建

安装 Node.js 24 和 npm，在项目根目录运行以下命令。

```powershell
npm ci
npm run build
```

按上面的安装步骤加载生成的 `dist` 文件夹。修改源码后重新构建并重载扩展。

### 测试和打包

```powershell
npm test
npm run package
npm run check:browser
```

`npm run package` 会重新构建并在项目根目录生成 `py-lowest-price.zip`。浏览器测试用 Playwright 和独立临时 Edge 配置文件回放模拟报价，不登录实际账号。可通过 `BROWSER` 和 `BROWSER_PATH` 指定其他 Chromium 程序。

### 发布新版本

将 `package.json`、`package-lock.json` 和 `public/manifest.json` 中的项目版本号同步更新并提交到 `main`。在该提交上创建并推送带说明的版本标签，例如下次发布 1.3.2 时运行以下命令。

```powershell
git tag -a v1.3.2 -m "在这里填写本次更新说明"
git push origin v1.3.2
```

[发布工作流](https://github.com/iMoonDay/py-lowest-price/actions/workflows/release.yml) 会校验标签和版本号，运行单元测试、构建打包和 Edge 浏览器测试。全部通过后，工作流会创建 GitHub Release，使用标签说明作为更新日志，并附上 `py-lowest-price.zip`。单独推送分支不会触发发布。
