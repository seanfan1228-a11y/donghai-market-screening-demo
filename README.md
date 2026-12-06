# 东海证券实习项目 · 收盘候选筛选工作台

[在线 Demo](https://seanfan1228-a11y.github.io/donghai-market-screening-demo/)

把项目中的日频筛选流程做成可交互演示。行情、证券和演示结果均为合成样本。

| 页面 | 可操作内容 |
| --- | --- |
| 规则筛选 | 选行情和历史分位，检查成交额与换手率门槛，查看量价信号、候选剔除原因和复核状态，导出 CSV |
| 基准对比 | 选择候选和 5／10／20 个交易日，比较个股、上证指数、创业板指、科创50与对应行业的同期表现 |
| 数据追溯 | 查看原始记录、清洗原因与结构化特征 JSON |

任选「常态行情」「普涨行情」「行情缺口」即可对比结果。指数和行业对照使用同一时间窗口，区间超额收益按个股收益减去基准收益计算。

筛选引擎使用 Python 标准库。GitHub Pages 读取 Python 预计算的各组演示结果，浏览器负责交互和展示。

## 本地运行

```bash
python docs/assets/screening-engine.py --browser docs/assets/screening-samples.js
python -m http.server 8000 --directory docs
```

本地入口为 `http://localhost:8000`。
