<p align="center">
  <img src="public/128.png" width="72" height="72" alt="">
</p>

<h1 align="center">PY 最低价</h1>

<p align="center">在 Steam 商店和愿望单里，查看 SteamPY 国区 CDKey 最低价和代购参考价。</p>

<p align="center">
  <strong><a href="https://github.com/iMoonDay/py-lowest-price/releases/latest/download/py-lowest-price.zip">下载最新版 ZIP</a></strong>
  · <a href="https://github.com/iMoonDay/py-lowest-price/releases">更新日志</a>
  · <a href="https://github.com/iMoonDay/py-lowest-price/issues">反馈问题</a>
</p>

<p align="center">
  <img src="docs/store.png" width="640" alt="商店页比价示例，Steam 售价 198 元，CDKey 有货价 148.50 元，代购参考价 158.40 元">
</p>

## 安装

适用于 Chrome 和 Edge 120 及以上版本。

1. 下载 `py-lowest-price.zip`，解压到一个固定文件夹。安装后请保留该文件夹。
2. 打开 `chrome://extensions/` 或 `edge://extensions/`，开启「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的文件夹，再刷新 Steam 页面。

## 查价

**商店页**自动查价。**愿望单**里点「点击查询」，有多个版本时可切换查看。

| 操作 | 用途 |
| --- | --- |
| 悬停在价格上 | 查看与 Steam 的差价和查询时间 |
| 点击价格 | 打开对应的 SteamPY 商品页 |
| 点击 ↻ | 刷新当前版本的报价 |
| 点击 SteamPY 或 PY | 打开设置，隐藏代购或填写 Token |

## 常见问题

<details>
<summary>绿勾和绿色价格分别代表什么？</summary>

**绿勾**表示已查到有货的 CDKey 最低价。若仍是空圈，点它可手动查价。

**绿色价格**表示最低报价比同版本 Steam 折后价更低。查不到 Steam 售价时，只比较显示的 SteamPY 报价。

</details>

<details>
<summary>如何更新扩展？</summary>

下载最新版 ZIP，解压覆盖原文件夹。在扩展管理页点击「重新加载」，再刷新 Steam 页面。

</details>

<details>
<summary>需要填写 Token 吗？</summary>

不用。默认通过 SteamPY 网页查价，浏览器可能会短暂打开后台标签页。填写 Token 后，扩展会优先通过 SteamPY 接口查价。

Token 仅保存在当前浏览器中，只发送给 SteamPY。可随时在设置里清除，请勿在共用设备上保存。

</details>
