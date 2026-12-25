# 东海证券实习项目 · A 股收盘筛选工作台

[在线 Demo](https://seanfan1228-a11y.github.io/donghai-market-screening-demo/)

用可复现的合成行情展示日频筛选流程。先隔离停牌、ST、新股和缺失数据，再按成交额和换手率的历史分位过滤。通过流动性门槛后，用涨停幅度、量价关系和换手率变化给候选标记依据。

| 页面 | 可操作内容 |
| --- | --- |
| 规则筛选 | 调整行情与分位，查看入选依据和候选池历史区间。量价背离或当日候选数量越界时优先复核。复核须提交结论和理由，可随 CSV 导出。 |
| 基准对比 | 切换 5／10／20 个交易日，查看个股和对应指数、行业的同期走势、滚动 5 日超额及量价指标。图表支持逐日读数。 |
| 数据追溯 | 查看处理依据、原始字段和包含时间序列与复核结论的候选特征 JSON。 |

超额收益按个股同期收益率减去基准同期收益率，分别对照上证指数、创业板指或科创 50，以及所属行业。滚动图的每个点都以当日为终点回看 5 个交易日。候选池趋势用前 10 日同规则候选数生成参考带，再检查当日数量是否越界。

复核按演示日期、行情场景、筛选分位和标的代码保存在当前浏览器。演示样本和阈值用于复现方法，实习中的行情接口、人机盲筛验证和入选后历史回溯未接入。

## 从数量预警到单股复核

[比较 P30、P45、P60](https://seanfan1228-a11y.github.io/donghai-market-screening-demo/compare.html#compare) · [查看单只标的与双基准走势](https://seanfan1228-a11y.github.io/donghai-market-screening-demo/compare.html#trace)

[![P45 下三种行情清洗、流动性和入选数量](docs/funnel.svg)](https://seanfan1228-a11y.github.io/donghai-market-screening-demo/compare.html#compare)

固定 P45 时，普涨样本有 12 只入选，超过此前 10 日的 3–8 只参考范围。行情缺口样本仅有 4 只入选，虽然数量仍在区间内，但通过清洗的标的从 20 只减少到 16 只。先核对剔除原因，再判断是否需要调整规则。

对照页直接读取同一份合成样本。选中一只候选可查看量价触发条件，以及 5、10、20 日相对指数和行业的表现。点击「在工作台复核这只标的」可带入场景、分位与标的代码，记录观察理由并导出候选名单。

## 本地运行

```bash
python docs/assets/screening-engine.py --browser docs/assets/screening-samples.js
python -m http.server 8000 --directory docs
```

筛选和统计由 Python 标准库计算。打开 `http://localhost:8000` 查看浏览器交互。
