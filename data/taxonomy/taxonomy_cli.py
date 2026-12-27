#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
全生物分类树（NCBI Taxonomy + 中文名）命令行查询工具

用法：
  python taxonomy_cli.py search 雪豹            # 中英文名/异名 模糊搜索
  python taxonomy_cli.py lineage 雪豹           # 显示完整分类路径（从根到该节点）
  python taxonomy_cli.py lineage 29064          # 也可用 tax_id
  python taxonomy_cli.py info 29064             # 查看节点详情（含直接下级）
  python taxonomy_cli.py tree 29064 --depth 2   # 打印子树
  python taxonomy_cli.py stats                  # 数据概览

数据库：与本脚本同目录的 ncbi_taxonomy_zh.sqlite
"""
import argparse
import os
import sqlite3
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(HERE, "ncbi_taxonomy_zh.sqlite")


def connect():
    if not os.path.exists(DB_PATH):
        sys.exit(f"找不到数据库：{DB_PATH}")
    con = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    return con


def disp(r):
    """节点的可读名称：中文名 学名 [tax_id]"""
    zh = r["name_zh"] or "-"
    return f"{zh}  {r['name']}  [{r['tax_id']}]"


def resolve(con, term):
    """把数字 tax_id 或名称解析为唯一节点；找不到/多个则打印候选并退出。"""
    if term.isdigit():
        r = con.execute("SELECT * FROM taxa WHERE tax_id=?", (int(term),)).fetchone()
        if not r:
            m = con.execute("SELECT new_tax_id FROM merged WHERE old_tax_id=?", (int(term),)).fetchone()
            if m:
                r = con.execute("SELECT * FROM taxa WHERE tax_id=?", (m["new_tax_id"],)).fetchone()
        if not r:
            sys.exit(f"没有 tax_id={term} 的节点")
        return r
    rows = con.execute(
        """SELECT * FROM taxa WHERE name_zh=? OR lower(name)=lower(?) OR tax_id IN
           (SELECT tax_id FROM zh_alts WHERE name=?) LIMIT 20""", (term, term, term)).fetchall()
    if not rows:
        rows = con.execute(
            """SELECT * FROM taxa WHERE name_zh LIKE ? OR name LIKE ? OR tax_id IN
               (SELECT tax_id FROM zh_alts WHERE name LIKE ?) LIMIT 21""",
            (f"%{term}%", f"%{term}%", f"%{term}%")).fetchall()
    if not rows:
        sys.exit(f"没有找到：{term}")
    if len(rows) > 1:
        # 同名（如属名、异名）时优先精确匹配
        exact = [r for r in rows if r["name_zh"] == term or r["name"].lower() == term.lower()]
        if len(exact) == 1:
            return exact[0]
        print(f"“{term}”匹配到 {len(rows)} 个节点，请用 tax_id 指定：")
        for r in rows[:20]:
            print(f"  {r['tax_id']:>9}  {r['rank_zh'] or r['rank']:<6} {disp(r)}")
        sys.exit(0)
    return rows[0]


def cmd_search(con, args):
    term = args.term
    seen = set()
    out = []
    sqls = [
        ("SELECT * FROM taxa WHERE name_zh=?", (term,)),
        ("SELECT * FROM taxa WHERE lower(name)=lower(?)", (term,)),
        ("SELECT t.* FROM taxa t JOIN zh_alts z ON z.tax_id=t.tax_id WHERE z.name=?", (term,)),
        ("SELECT * FROM taxa WHERE name_zh LIKE ?", (f"{term}%",)),
        ("SELECT * FROM taxa WHERE name LIKE ?", (f"{term}%",)),
        ("SELECT * FROM taxa WHERE name_zh LIKE ?", (f"%{term}%",)),
        ("SELECT * FROM taxa WHERE name LIKE ?", (f"%{term}%",)),
        ("SELECT t.* FROM taxa t JOIN zh_alts z ON z.tax_id=t.tax_id WHERE z.name LIKE ?", (f"%{term}%",)),
        ("SELECT t.* FROM taxa t JOIN synonyms s ON s.tax_id=t.tax_id WHERE s.name LIKE ?", (f"%{term}%",)),
    ]
    for sql, par in sqls:
        for r in con.execute(sql + " LIMIT 50", par):
            if r["tax_id"] not in seen:
                seen.add(r["tax_id"])
                out.append(r)
        if len(out) >= args.limit * 3:
            break
    if not out:
        print("没有找到匹配的节点。")
        return
    print(f"共显示前 {min(len(out), args.limit)} 条（按匹配优先级排序）：")
    print(f"{'tax_id':>9}  {'等级':<6} {'中文名':<16} {'学名':<42} 中文名来源")
    for r in out[: args.limit]:
        print(f"{r['tax_id']:>9}  {(r['rank_zh'] or r['rank']):<6} {(r['name_zh'] or '-'):<16} {r['name']:<42} {r['zh_source'] or ''}")


def cmd_lineage(con, args):
    r = resolve(con, args.term)
    path = []
    cur = r
    guard = 0
    while True:
        path.append(cur)
        if cur["parent_id"] == cur["tax_id"]:
            break
        cur = con.execute("SELECT * FROM taxa WHERE tax_id=?", (cur["parent_id"],)).fetchone()
        if cur is None:
            break
        guard += 1
        if guard > 100:
            break
    path.reverse()
    print(" → ".join(f"{p['name_zh'] + ' ' if p['name_zh'] else ''}{p['name']}({p['rank_zh'] or p['rank']})" for p in path))
    print()
    print(f"目标：{disp(r)}    等级：{r['rank_zh'] or r['rank']}    中文名来源：{r['zh_source'] or '无'}")
    if r["name_en"]:
        print(f"英文俗名：{r['name_en']}")


def cmd_info(con, args):
    r = resolve(con, args.term)
    print(f"tax_id      : {r['tax_id']}")
    print(f"学名        : {r['name']}")
    print(f"中文名      : {r['name_zh'] or '（暂无）'}   来源: {r['zh_source'] or '-'}")
    print(f"等级        : {r['rank']} / {r['rank_zh'] or ''}")
    print(f"英文俗名    : {r['name_en'] or '-'}")
    print(f"父节点      : {r['parent_id']}")
    kids = con.execute("SELECT COUNT(*) c FROM taxa WHERE parent_id=?", (r["tax_id"],)).fetchone()["c"]
    print(f"直接下级数  : {kids}")
    if kids:
        print("直接下级：")
        for k in con.execute("SELECT * FROM taxa WHERE parent_id=? ORDER BY name LIMIT 30", (r["tax_id"],)):
            print(f"  {k['tax_id']:>9}  {(k['rank_zh'] or k['rank']):<6} {k['name_zh'] or '-':<14} {k['name']}")
        if kids > 30:
            print(f"  ...（其余 {kids - 30} 个省略）")


def cmd_tree(con, args):
    r = resolve(con, args.term)
    print(disp(r), f"({r['rank_zh'] or r['rank']})")

    def rec(tid, prefix, depth):
        if depth >= args.depth:
            return
        kids = con.execute("SELECT * FROM taxa WHERE parent_id=? ORDER BY name", (tid,)).fetchall()
        cap = args.max_children
        for i, k in enumerate(kids[:cap]):
            last = (i == len(kids) - 1) or (i == cap - 1)
            print(f"{prefix}{'└─ ' if last else '├─ '}{disp(k)}  ({k['rank_zh'] or k['rank']})")
            rec(k["tax_id"], prefix + ("   " if last else "│  "), depth + 1)
        if len(kids) > cap:
            print(f"{prefix}   …（其余 {len(kids) - cap} 个下级已省略，可用 info {tid} 或 --max-children 调整）")

    rec(r["tax_id"], "", 0)


def cmd_stats(con, args):
    q = lambda s: con.execute(s).fetchone()[0]
    print("NCBI Taxonomy 全生物分类树（附中文名）")
    print(f"  节点总数      : {q('SELECT COUNT(*) FROM taxa'):,}")
    print(f"  有中文名的节点: {q('SELECT COUNT(*) FROM taxa WHERE name_zh IS NOT NULL'):,}")
    print(f"  异名/别名     : {q('SELECT COUNT(*) FROM synonyms'):,}")
    print(f"  其他中文别名  : {q('SELECT COUNT(*) FROM zh_alts'):,}")
    print("  各等级（节点数 / 有中文名）:")
    for r in con.execute("""SELECT COALESCE(rank_zh, rank) rz, COUNT(*) n, SUM(name_zh IS NOT NULL) z
                            FROM taxa GROUP BY rank ORDER BY n DESC LIMIT 14"""):
        print(f"    {r[0]:<8} {r[1]:>9,}  {r[2]:>8,}")
    print("  中文名来源:")
    for r in con.execute("SELECT COALESCE(zh_source,'-'), COUNT(*) FROM taxa GROUP BY 1 ORDER BY 2 DESC"):
        print(f"    {r[0]:<10} {r[1]:>9,}")


def main():
    ap = argparse.ArgumentParser(description="全生物分类树（NCBI + 中文名）查询工具")
    sub = ap.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("search", help="按中文名/学名/异名搜索")
    s.add_argument("term"); s.add_argument("--limit", type=int, default=20)
    s.set_defaults(func=cmd_search)

    s = sub.add_parser("lineage", help="显示分类路径")
    s.add_argument("term"); s.set_defaults(func=cmd_lineage)

    s = sub.add_parser("info", help="节点详情")
    s.add_argument("term"); s.set_defaults(func=cmd_info)

    s = sub.add_parser("tree", help="打印子树")
    s.add_argument("term"); s.add_argument("--depth", type=int, default=2)
    s.add_argument("--max-children", type=int, default=100, dest="max_children")
    s.set_defaults(func=cmd_tree)

    s = sub.add_parser("stats", help="数据概览")
    s.set_defaults(func=cmd_stats)

    args = ap.parse_args()
    con = connect()
    args.func(con, args)


if __name__ == "__main__":
    main()