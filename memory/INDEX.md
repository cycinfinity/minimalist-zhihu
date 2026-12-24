# 记忆索引

只列当前有效记忆。按“何时适用”判断是否需要打开 [RECORDS.md](RECORDS.md) 对应条目及其依据。索引不替代项目说明或交接；初始软上限 30 条，超出先合并、淘汰或上移为规则。

| ID | 一句话 | 类型 | 何时适用 | 状态 | 最后核实 | 依据 |
| --- | --- | --- | --- | --- | --- | --- |
| D-001 | 扩展只申请 `storage` 权限，只保存 `enabled` 布尔；不缓存账号、不读 Cookie、不拦截网络、无遥测。 | 决策/约束 | 调整权限、存储、账号解析、收藏入口或数据行为时 | 有效 | 2026-12-23（README/ACCEPTANCE） | [README](../README.md)、[ACCEPTANCE](../ACCEPTANCE.md) |
| D-002 | 复用原生 React 节点并调整位置/显示，不搬动或重写；未知结构保留原站；推荐标记只属于 URL／当前历史，不持久化。 | 决策/约束 | 改布局/CSS、DOM 适配、路由或推荐入口时 | 有效 | 2026-12-23（README/ACCEPTANCE） | [README](../README.md)、[ACCEPTANCE](../ACCEPTANCE.md) |
| D-003 | 自动测试只用受控样例，不代表真实知乎或登录态验收；登录态结论必须由用户按 `ACCEPTANCE.md` 实测，不绕过登录或风控。 | 决策/约束 | 报告测试结果、调整验收范围或声称登录态适配完成时 | 有效 | 2026-12-23（README/ACCEPTANCE） | [ACCEPTANCE](../ACCEPTANCE.md)、[README](../README.md) |
