# 全生物分类树 · 中文版

构建日期：2026-12-21　｜　全部文件位于本目录，离线可用

这里有两套互补的生物分类树数据，均带中文名：

| 数据集 | 规模 | 中文名覆盖 | 定位 |
|---|---|---|---|
| **NCBI Taxonomy 全量树**（`ncbi_taxonomy_zh.*`） | 3,472,433 个节点 | 191,209 个节点有中文名（约 18.8 万个不同中文名） | 全球最全，含大量未培养微生物、菌株、病毒；中文名靠多源自动匹配，覆盖偏科 |
| **中国生物物种名录 2026 树**（`colchina_2026_tree.*`） | 199,636 个节点 | 179,738 个节点有中文名（90.0%） | 中国科学院官方名录，中国分布物种的中文名、拼音、接受名/异名/种下单元统计齐全 |

> 简单说：**查"中国常见的动植物菌"用中国名录，中文名最权威；查"什么都行、要全"用 NCBI 树。**

---

## 一、文件清单

| 文件 | 大小 | 说明 |
|---|---|---|
| `ncbi_taxonomy_zh.sqlite` | 537 MB | NCBI 全量分类树 + 中文名（SQLite，已建索引） |
| `ncbi_taxonomy_zh.tsv.gz` | 42 MB | 同一份 NCBI 数据的 TSV 文本（3,472,433 行） |
| `colchina_2026_tree.sqlite` | 66 MB | 中国生物物种名录 2026 完整分类树（SQLite，已建索引） |
| `colchina_2026_tree.tsv.gz` | 9.4 MB | 中国名录树的 TSV 文本（199,636 行） |
| `分类树大纲_域界门纲目科.txt` | 0.8 MB | NCBI 树的大纲视图（域/界/门/纲/目/科 分层缩进，16,898 行），直接文本阅读 |
| `taxonomy_cli.py` | — | 命令行查询工具（仅依赖 Python 3 标准库，查 NCBI 库） |

---

## 二、NCBI 全量树（`ncbi_taxonomy_zh.sqlite`）

### 表结构

```sql
taxa(
  tax_id     INTEGER PRIMARY KEY,  -- NCBI taxonomy id
  parent_id  INTEGER,              -- 父节点 id（root 的 tax_id=1、parent_id=1 为自环）
  rank       TEXT,                 -- 英文等级：species / genus / family / clade / no rank / strain ...
  rank_zh    TEXT,                 -- 中文等级：种 / 属 / 科 / 分支 / 未定级 / 菌株 ...（48 种全部有译名）
  name       TEXT,                 -- 拉丁学名
  name_zh    TEXT,                 -- 中文名（无则为 NULL）
  zh_source  TEXT,                 -- 中文名来源：colchina / taicol / inat / wikidata
  name_en    TEXT                  -- 英文俗名（NCBI genbank common name / common name，约 3.8 万个）
);
synonyms(name TEXT, tax_id INTEGER);   -- 异名/曾用名（来自 NCBI altnames，662,009 条）
zh_alts(tax_id INTEGER, name TEXT, src TEXT);  -- 中文别名：繁体原名、简繁变体等（315,744 条）
merged(old_tax_id INTEGER PRIMARY KEY, new_tax_id INTEGER);  -- 已合并的旧 taxid → 新 taxid（105,882 条）
delnodes(tax_id INTEGER PRIMARY KEY);  -- 已删除的 taxid（343,333 条）
meta(key TEXT, value TEXT);            -- 元信息：title/build_date/source_ncbi/total_nodes/nodes_with_zh/sources_zh
-- 索引：ix_taxa_parent, ix_taxa_name, ix_taxa_zh, ix_synonyms_name, ix_synonyms_tax, ix_zh_alts_name, ix_zh_alts_tax
```

### 节点统计（总数 3,472,433）

| rank | 节点数 | 有中文名 | 覆盖率 |
|---|---:|---:|---:|
| species 种 | 2,840,681 | 139,287 | 4.9% |
| genus 属 | 147,526 | 34,308 | 23.3% |
| family 科 | 12,109 | 6,740 | 55.7% |
| order 目 | 2,210 | 1,240 | 56.1% |
| class 纲 | 649 | 327 | 50.4% |
| phylum 门 | 343 | 124 | 36.2% |
| kingdom 界 | 22 | 19 | — |
| domain 域 | 3 | 3 | 100%（Bacteria 细菌域 / Archaea 古菌域 / Eukaryota 真核域） |
| subspecies 亚种 | 36,199 | 2,183 | — |
| varietas 变种 | 11,181 | 2,174 | — |
| no rank 未定级 / strain 菌株 / clade 分支 等 | 约 42 万 | 约 4,700 | — |

- 种 + 种下（亚种/变种/变型等）合计约 **14.4 万**个有中文名。
- 中文名来源：`wikidata` 111,033、`colchina`（中国物种名录 2023）66,960、`taicol`（台湾物种名录）11,373、`inat` 1,843。
- 顶层：root(1) 下为 Viruses 病毒(10239)、cellular organisms 细胞生物(131567)、unclassified entries、other entries。

### 中文名怎么来的（按优先级合并）

1. **中国生物物种名录 2023**（GBIF China 归档，俗名 12.9 万条）→ `colchina`
2. **iNaturalist 中文名**（wsyxbcl/iNat-chs-names，植物约 1 万条）→ `inat`
3. **台湾物种名录 TaiCOL**（11.1 万条，繁体转简体）→ `taicol`
4. **Wikidata 中文标签**（按 P685 NCBI taxid、P225 学名、异名、旧 taxid 四路匹配）→ `wikidata`

全部中文名做了繁→简转换；优先取"主要来源"的正式名，其余放入 `zh_alts` 作别名。

---

## 三、中国生物物种名录 2026 完整树（`colchina_2026_tree.sqlite`）

来源：物种2000中国节点 <http://www.sp2000.org.cn> 的"分类树浏览"接口逐层抓取（zTree 异步接口，约 20 万节点全量，0 失败）。

### 表结构

```sql
nodes(
  id         TEXT PRIMARY KEY,  -- 站点节点 uuid
  parent_id  TEXT,              -- 父节点 uuid（7 个界为 NULL）
  lv         INTEGER,           -- 层级：0 界 / 1 门 / 2 纲 / 3 目 / 4 科 / 5 属 / 6 种（含种下类群的祖先）/ 7 种下
  rank       TEXT,              -- 英文学术等级名：kingdom/phylum/class/order/family/genus/species/subspecies/varietas/forma/infraspecific ...
  rank_zh    TEXT,              -- 中文等级：界/门/纲/目/科/属/种/亚种/变种/变型/种下
  latin      TEXT,              -- 拉丁学名
  zh         TEXT,              -- 中文名（可为空字符串）
  pinyin     TEXT,              -- 拼音（站点提供）
  is_parent  INTEGER,           -- 1=内部节点，0=叶节点
  acc        INTEGER,           -- 接受的种下单元数（内部节点的 (acc.…) 统计）
  syn        INTEGER,           -- 异名数 (syn.…)
  sp         INTEGER            -- 该子树下的物种数 (sp.…)
);
meta(key, value);  -- title/build_date/source/total_nodes/leaf_nodes/nodes_with_zh
-- 索引：ix_nodes_parent, ix_nodes_zh, ix_nodes_latin
```

TSV 列：`id, parent_id, level(=lv), rank, rank_zh, latin, name_zh, pinyin, is_parent, acc, syn, sp`（按 lv, latin 排序）。

### 统计

| 等级 | 节点数 | 有中文名 |
|---|---:|---:|
| 界 kingdom | 7 | 7 |
| 门 phylum | 60 | 60 |
| 纲 class | 188 | 173 |
| 目 order | 786 | 755 |
| 科 family | 3,819 | 3,555 |
| 属 genus | 25,909 | 23,309 |
| 种 species | 155,255 | 140,552 |
| 亚种 subspecies | 6,394 | 4,173 |
| 变种 varietas | 6,744 | 6,738 |
| 变型 forma | 232 | 230 |
| 种下（未标亚种/变种缩写）infraspecific | 235 | 186 |
| 无等级（极少数异常，单名节点）| 7 | 0 |
| **合计** | **199,636** | **179,738（90.0%）** |

- 种及种下单元（lv 6–7）合计 168,868 个节点，其中 151,880 个有中文名（90.0%）。
- 内部节点 37,609、叶节点 162,027；孤节点 0。
- 7 个界（括号内为 acc/syn/sp）：Animalia 动物界(83180/67338/77778)、Plantae 植物界(48356/72259/40786)、Fungi 真菌界(31111/10977/31110)、Protozoa 原生动物界、Chromista 色素界、Viruses 病毒、Bacteria 细菌界。
- 无中文名的 19,898 个节点多为未描述/无俗名的细菌、真菌等；其余节点拉丁名与中文名成对出现，多数中文名带拼音。

### 示例

```
Animalia 动物界 → Chordata 脊索动物门 → Mammalia 哺乳纲 → CARNIVORA 食肉目 → Felidae 猫科 → Panthera 豹属 → Panthera uncia 雪豹
```

---

## 四、命令行工具 `taxonomy_cli.py`（查 NCBI 库）

```bash
cd 全生物分类树_中文版
python3 taxonomy_cli.py search 大熊猫          # 按中文/拉丁/异名搜索
python3 taxonomy_cli.py lineage 雪豹           # 从根到该节点的完整分类路径
python3 taxonomy_cli.py lineage "Escherichia coli"
python3 taxonomy_cli.py info 9646              # 节点详情（等级、来源、英文名、异名等）
python3 taxonomy_cli.py tree 猫科 --depth 2    # 打印子树（--max-children 默认 100）
python3 taxonomy_cli.py stats                  # 数据概览
```

搜索与路径示例输出：

```
雪豹  Panthera uncia  [29064]  (中文来源: colchina, 英文俗名: snow leopard)
  lineage 雪豹 → 全生物 root → cellular organisms → Eukaryota 真核域 → … → Carnivora 食肉目 → Felidae 猫科 → Panthera 豹属 → Panthera uncia 雪豹
```

也可直接写 SQL 查库，例如"找所有以'海'开头的中文名"：

```sql
SELECT name, name_zh, rank_zh FROM taxa WHERE name_zh LIKE '海%' LIMIT 20;
```

查中国名录库：

```sql
SELECT latin, zh, pinyin, rank_zh, acc, syn, sp FROM nodes WHERE latin LIKE 'Ailuropoda%';
```

---

## 五、数据来源与许可 / 引用

| 数据 | 来源 | 许可与引用 |
|---|---|---|
| NCBI Taxonomy（nodes/names/merged/delnodes/altnames） | <https://ftp.ncbi.nlm.nih.gov/pub/taxonomy/taxdump.tar.gz> | 美国联邦政府公开数据（公共领域） |
| 中国生物物种名录 2023（中文俗名） | GBIF China 归档 `gbifchina.org.cn/archive.do?r=chinacol2023` | CC BY-NC 4.0（GBIF 元数据标注），引用：中国科学院生物多样性委员会《中国生物物种名录》 |
| 中国生物物种名录 2026 完整分类树 | 物种2000中国节点 <http://www.sp2000.org.cn> 分类树浏览 | 官网声明供全球用户自由下载使用；引用：The Biodiversity Committee of Chinese Academy of Sciences, Catalogue of Life China 2026 Annual Checklist |
| TaiCOL 台湾物种名录 | <https://ipt.taibif.tw/archive.do?r=taibnet_com_all> | CC BY 4.0，引用：Taiwan Catalogue of Life (TaiCOL) |
| iNaturalist 中文名（植物） | GitHub `wsyxbcl/iNat-chs-names` | 随 iNaturalist 数据（CC BY-NC 4.0） |
| Wikidata 中文标签 | Wikidata Query Service（QLever 端点） | CC0 |

> 学术发表或公开作品中使用本数据时，请按上表引用原始名录（尤其是《中国生物物种名录》）。

---

## 六、已知局限

- **NCBI 树的中文名是自动匹配的，未经人工复核**：① 同一中文名可能对应多个物种（同词多物，如"小卷蛾"对应多种昆虫）；② 少量台港译名、生僻或异体写法（已尽量保留到 `zh_alts`）；③ 个别从属名/种加词误配（如把属名当种名）；④ 所有中文名已转为简体，繁体原名见 `zh_alts`。
- **NCBI 约 95% 的种级节点没有中文名**：主要是未培养微生物、菌株、病毒和国外新种；有俗名的中国区系物种覆盖率较高（种+种下约 14.4 万）。
- **中国名录 2026 树有 19,898 个节点无中文名**（多为细菌、真菌等未起俗名的类群，以及 7 个只有属名/拼写异常的单名节点）；来源站点的极少数俗名带标本/文献标注已被清洗，个别原始站点数据本身不规范（如俗名混入拉丁词、亚种括号注解）保留原样。
- 中国名录树中文名与拼音来自站点，未做同物异名合并；子树统计 `acc/syn/sp` 为站点原始数字（抓取时点 2026-12-21）。
- 两套树各自独立（`id` 体系不同）：NCBI 用整数 taxid，中国名录用站点 uuid；如需把中国名录的中文名映射到 NCBI，可用学名 `latin` ↔ `taxa.name` 做匹配。

## 七、更新方法

- NCBI：下载新的 `taxdump.tar.gz` 解压，把 `nodes.dmp` / `names.dmp` 重导入并复用中文名匹配即可。
- 中国名录树：重跑 `crawl_colchina.py`（8 线程，约 30 分钟），脚本位于构建时的云主机临时目录 `/home/user/taxdata_tmp/`（若该目录已清理，可按第三节的接口说明重新实现：先 GET `/browse/browse_taxa` 取 `_csrf` 与 cookie，再 POST `/browse/taxa_tree_children` 参数 `id=<uuid>&lv=<父lv+1>`）。
---

## 附：本仓库中的存放形式（GitHub 版）

- 为满足 GitHub 单文件 100 MB 的硬限制，NCBI 全量库以 `ncbi_taxonomy_zh.sqlite.7z`（约 86 MiB）存放；解压后即得到上文的 `ncbi_taxonomy_zh.sqlite`（512 MiB）：
  - Windows：`"C:\Program Files\7-Zip\7z.exe" x ncbi_taxonomy_zh.sqlite.7z`（7-Zip 下载：<https://www.7-zip.org/>）
  - macOS / Linux：`7z x ncbi_taxonomy_zh.sqlite.7z`
- 其余文件（`colchina_2026_tree.sqlite`、`ncbi_taxonomy_zh.tsv.gz` 等）均为原样。
- 全部为静态参考数据；`taxonomy_cli.py` 只读打开数据库，不会改动任何文件。
