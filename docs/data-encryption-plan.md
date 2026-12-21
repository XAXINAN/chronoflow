# 敏感数据加密设计

本文描述当前代码的加密设计、密钥、索引、轮换和上线前需要核实的事项；不是生产环境已启用加密的证明。文档总览见 [README](README.md)，需求与验收见[技术需求说明](技术需求说明.md)。

## 范围与现状

- 日程的标题、备注、地点、详细地址和坐标，以及待办的标题、地点和坐标，当前存储在 PostgreSQL 业务表中。
- `users.phone` 和 `email_bindings.email` 当前有唯一索引；手机号同时用于验证码登录、密码登录、换绑和后台账户检索。后台当前支持按手机号片段查询，不能简单替换为精确匹配索引。
- 短信出库表保存手机号和验证码负载；两者加密，旧的供应商错误详情在迁移时清除，避免其中残留手机号或消息内容。验证码和限流标识使用带密钥摘要。
- 实名姓名和证件号通过独立的 `RealNameSupport` 进行 Fernet 兼容加密；它不再承担 OSS 客户端职责（对象存储位于 `common.storage.ObjectStore`）。应保留现有数据兼容性，不直接更换其密钥或格式。
- 业务附件位于对象存储，数据库字段加密不能保护附件；数据库磁盘、备份和对象存储是否启用静态加密，需要通过实际部署环境核实。

## 应用层保护范围

新代码将日程标题、备注、地点、地址和坐标，以及待办标题、地点和坐标序列化后以认证加密存入 `protected_payload`。密文与表、用户 ID 和记录 ID 绑定。原字段用于迁移兼容：迁移和新写入将标题设为空字符串，其他受保护字段置空。服务端读旧记录前必须先完成迁移；缺失密钥或密文会报错，不会回落读取明文。

手机号、邮箱及短信出库的手机号也使用认证加密；批量日程请求的内容摘要先加密后存储，避免摘要直接暴露给数据库读取者。时纪号、记录 ID、日程时间、重复规则、完成状态、附件元数据和行数等仍可见。附件内容由 OSS 服务端加密保护，具体配置见 [部署文档](deployment.md)。

手机号和邮箱的精确查询使用独立密钥的 HMAC 索引，大小写及空格处理保留原业务规则。后台手机号片段查询通过独立域的 HMAC 子串索引完成；它会暴露相等关系和不同用户之间的子串重合关系，尤其短子串可通过频率推断，不能把它当成隐藏所有信息的搜索方案。后台查询中的 `%` 和 `_` 现在作为普通文本，而不是 SQL 通配符。时纪号按完整值、忽略大小写查询。索引密钥与任何数据加密密钥必须不同，修改索引密钥前必须先执行下面的离线索引轮换。

账户令牌失效计数器保存在 `user_token_versions` 与 `admin_token_versions`，不再混入 `revoked_user_tokens`；撤销表只保存真实撤销令牌哈希。

实名信息的 Fernet 字段另有 `real_name_encrypted_format_check` 格式检查（允许空值，兼容未实名账号），其密钥轮换仍需单独流程，不属于 `SENSITIVE_DATA_KEYS` 工具范围。

`SENSITIVE_DATA_ACTIVE_KEY` 指定新写入使用的密钥 ID；`SENSITIVE_DATA_KEYS` 用逗号分隔 `ID=Base64密钥`，每个密钥必须是独立随机生成的 32 字节。`SENSITIVE_CONTACT_INDEX_KEY` 是另一个独立随机 32 字节 Base64 密钥，用于联系人精确查询和片段查询。任何环境都必须显式配置密钥，不存在默认密钥。密钥应由受控密钥管理系统注入，限制读取权限并与数据库、备份分离；不要提交真实密钥、放进命令行或写入日志。

两个离线迁移入口分别在独立事务内锁表并转换旧行，异常时各自回滚；重复运行会先验证已有密文。密钥错误或缺失时不能读取加密后的字段。正式部署需要先停止所有旧版写入、做可恢复备份并在隔离副本演练，再执行结构迁移、数据迁移、约束校验与版本切换；迁移事务可能长时间锁表。转换只改变可见的当前行，不保证清除 PostgreSQL 旧行版本、磁盘空闲空间、历史 WAL、旧备份或存储快照中的明文；这些副本仍需磁盘/备份加密、受控保留及安全处置。

先在 `app/backend` 执行 `./mvnw -pl server -am package -DskipTests` 构建可执行 jar。迁移入口（两个都必须运行，执行顺序见部署文档；以下命令在仓库根目录执行）：

```sh
java -Dloader.main=com.chronocloud.chronoflow.common.security.SensitiveRecordMigration \
  -cp app/backend/server/target/chronoflow-business-1.0.0.jar org.springframework.boot.loader.launch.PropertiesLauncher
java -Dloader.main=com.chronocloud.chronoflow.common.security.SensitiveContactMigration \
  -cp app/backend/server/target/chronoflow-business-1.0.0.jar org.springframework.boot.loader.launch.PropertiesLauncher
```

执行进程需要从受保护的运行环境获得 `SPRING_DATASOURCE_URL`、`SPRING_DATASOURCE_USERNAME`、`SPRING_DATASOURCE_PASSWORD` 和上述三个密钥配置。不可将真实值写入命令行、版本库或日志。

## 密钥轮换与恢复

数据加密密钥轮换时，先在受保护环境中加入新旧密钥，例如 `SENSITIVE_DATA_KEYS=v1=<旧>,v2=<新>`，将 `SENSITIVE_DATA_ACTIVE_KEY` 指向 `v2`，停止所有写入并备份数据库及密钥；使用同样的 `java -Dloader.main=... -cp ... PropertiesLauncher` 方式执行 `com.chronocloud.chronoflow.common.security.SensitiveDataRotation`。它在一个事务内验证并重新加密所有日程、待办、批量摘要、联系方式和出库手机号；失败则回滚。之后用新旧密钥验证、恢复服务并演练恢复。旧密钥必须保留到需要保留的旧备份和 WAL 都不再需要它；仅切换当前 ID 不会自动重加密旧数据。实名认证的 `REALNAME_DATA_KEY` 和既有验证码出库负载依然分别使用原密钥机制，不由此工具轮换。

索引密钥轮换时，停止写入并备份；保留当前 `SENSITIVE_CONTACT_INDEX_KEY`，额外设置独立的 `SENSITIVE_CONTACT_INDEX_NEXT_KEY`，运行 `com.chronocloud.chronoflow.common.security.ContactIndexRotation`。该工具在一个事务内验证旧索引，重建手机号、片段及邮箱索引；失败回滚。提交成功后把应用的 `SENSITIVE_CONTACT_INDEX_KEY` 改为新值再启动，保留旧值用于旧备份恢复。两种轮换都需要足够的数据库空间、维护窗口和隔离副本演练；不要在旧版服务仍可写入时执行。

## 实施原则

1. 使用成熟库提供的认证加密，密钥与数据库分开保管；密钥必须有版本标识，并设计轮换与恢复。生产环境缺少或无法读取密钥时应明确失败，不能静默保存明文。
2. 针对手机号和邮箱的精确查找使用独立密钥的查询索引，保持规范化、唯一性和并发行为；密文、查询索引和密钥的用途应分离。片段查询需要另行设计，并明确其信息泄露及性能代价。
3. 将用户归属和字段用途绑定到加密上下文，避免不同用户、表或字段之间的密文被错误替换。禁止把明文或密钥写入日志。
4. 使用可重试的迁移，明确旧版与新版服务能否并行；完成前不能声称历史数据已被加密。迁移必须考虑数据库约束、事务、并发写入、备份恢复、回滚及残留在旧备份或 WAL 中的明文。
5. 验证新写入、读取、更新、删除、登录、换绑、搜索、批量操作、密钥缺失和密文损坏等路径；在隔离 PostgreSQL 上验证旧数据升级、重试和恢复，避免连接生产数据库执行测试。

## 检查边界

`database/scripts/audit-sensitive-storage.sql` 检查字段状态、索引存在性、预期的加密约束名称及其验证状态、必要的非空约束，以及当前数据库连接是否使用 TLS。约束名称存在不证明其定义未被修改，需与迁移脚本逐项核对。该检查不能认证所有密文，也不能证明磁盘、备份、快照或 OSS 的实际加密配置。生产环境需要在云控制台、存储配置和备份恢复演练中逐项确认。
