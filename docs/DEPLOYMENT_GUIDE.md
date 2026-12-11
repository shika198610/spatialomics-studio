# 生产部署与本机预演

Compose 的默认入口仅绑定 `127.0.0.1:8080`。`LOCAL_FULL` 使用原有 `backend.main:app` 和 Windows 启动脚本。`PUBLIC_DEMO` 使用静态生产构建与 `backend.public_api:app`。公网部署需要由服务器管理者配置 HTTPS。

```mermaid
flowchart LR
    Browser -->|HTTP loopback or HTTPS| Nginx
    Nginx --> Assets[React static resources]
    Nginx -->|internal Docker network| Gateway[Public API and bounded queue]
    Gateway -->|private loopback| Compute[Frozen scientific engine]
    Compute --> Sources[Read-only verified matrices]
    Compute --> Cache[Bounded memory caches]
```

## 准备与启动

需要 Docker Engine 和 Docker Compose v2、Python 3.12。数据获取与启动分开。在仓库根目录运行。

```sh
python scripts/download_data.py
python -m scripts.stage_public_data
docker compose config --quiet
docker compose build
docker compose up -d --wait
docker compose ps
curl -f http://127.0.0.1:8080/api/health
curl -f http://127.0.0.1:8080/api/capabilities
```

下载步骤可使用已有源目录。`stage_public_data` 检查注册 SHA-256，只复制九个去重矩阵文件。`STUDIO_SOURCE_DIR` 可指向已有的核验目录，Linux 上容器 UID `10001` 需具有目录遍历及文件读取权限。目录不能含 `local/`。重启使用同一只读宿主机挂载。缺少挂载时启动失败，缺少或无法校验矩阵时科学 API 返回明确错误。`/api/health` 检查进程，`/api/datasets` 报告源可用性。[数据说明](DATASET.md)

浏览器入口为 [本机预演](http://127.0.0.1:8080/)。Hash 路由由浏览器解析。原 Windows 脚本继续使用宿主机 `4195` 和 `8000`。Compose 的 `8000` 与 `8001` 留在容器内部。

## 功能与限额

- 实时 K-means、融合、UMAP、KNN、特征统计及比较使用完整注册矩阵。导入、归档、谱聚类仅在本地完整版使用。公开 API 限定同源白名单，任务状态只返回进度。浏览器间各自保存 ROI、历史和教程进度。
- 1 个计算进程、最多 2 项排队。默认排队上限 18 秒、实际计算上限 120 秒、JSON 512 KiB。队列忙返回 `429`。计算超时返回 `504` 并终止旧计算进程，启动替代进程。进程重启时内存缓存失效。
- Nginx 每 IP 限制 API 每秒 20 次及计算 POST 每分钟 60 次，并配置短时突发额度。代理读超时 240 秒，网关独立限制实际计算。科学线程数设为 2。后端容器默认 2 vCPU / 6 GiB，前端默认 0.5 vCPU / 256 MiB。
- 科学结果沿用引擎的有界内存缓存，键包含数据版本与有效配置。论文 CSV 待独立核验及转换后才考虑充当生产缓存。`/cache/numba` 和 `/tmp` 有容量上限，容器重启后可重新生成。访问日志不含请求体和查询字符串，默认保留三份 10 MiB 文件。

```sh
docker compose logs --tail=100 frontend backend
docker stats --no-stream
docker compose restart
docker compose stop
docker compose down
```

更新前保留已经验收的镜像标识与部署配置。更新后执行 `docker compose up -d --wait`，核对健康、目录和一项 KNN。回退使用已验收镜像和配置，继续挂载相同源目录。备份数据散列、配置和版本化镜像，浏览器状态需要由使用者导出。

## HTTPS

优先使用现有学校子域名或独立域名。以宿主机管理证书与自动续期，将完整链和私钥部署到仅供 Studio 的目录，允许容器 UID `101` 读取所需文件。证书更新后执行 `docker compose exec frontend nginx -s reload`。

```sh
# 在经过批准的服务器上，用私有 .env 设置证书目录及端口
# STUDIO_CERT_DIR=/path/to/studio-certs
# STUDIO_HTTPS_PORT=443
# STUDIO_HTTPS_BIND=0.0.0.0
docker compose -f compose.yaml -f compose.https.yaml config --quiet
docker compose -f compose.yaml -f compose.https.yaml up -d --wait
```

防火墙只对外开放 HTTPS，证书验证需要时开放 `80`。SSH 采用密钥与来源限制。若机构网关终止 HTTPS，需核对真实客户端 IP 和限流，仅信任明确配置的上游代理。IP 证书可用但周期较短，需自动续期。不要把 `.env` 和私钥放入发布树。[Compose 挂载说明](https://docs.docker.com/reference/compose-file/container-spec/) · [Let’s Encrypt 短期 IP 证书](https://letsencrypt.org/2026/03/11/shorter-certs-certbot/)
