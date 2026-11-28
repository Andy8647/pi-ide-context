/**
 * 状态行 / 注入上下文 / 展示工具的回归测试。
 * v0.4 起不再有项目匹配逻辑,这里只覆盖留下的纯函数:
 *   - statusLine:有选区时追加行数;没有选区时只剩两个字形
 *   - formatContext:轻量块必带,编辑器报了选区就附上文本(不看选了多久),超长截断
 *   - relTime / shortDir:展示格式
 *
 * 运行:node --test test/*.test.ts(经 `npm run verify` 跑)
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
	appendSelectionQuote,
	dispWidth,
	formatContext,
	pickerRows,
	relTime,
	selectionEntryLine,
	shortDir,
	statusLine,
	truncateW,
} from "../src/index.ts";

type State = Parameters<typeof statusLine>[0];

const NOW = 1_800_000_000;

function state(over: {
	file?: string | null;
	name?: string;
	cwd?: string;
	selection?: {
		text: string;
		selected_at: number | null;
		startLine?: number;
		endLine?: number;
	} | null;
}): State {
	const sel = over.selection;
	return {
		pid: 1,
		cwd: over.cwd ?? "/tmp/proj",
		timestamp: NOW,
		app: "nvim",
		active_buffer: {
			file: over.file === undefined ? "/tmp/proj/main.ts" : over.file,
			name: over.name ?? "main.ts",
			language: "typescript",
			cursor: { line: 42, column: 10 },
			selection: sel
				? {
						start: { line: sel.startLine ?? 40, column: 1 },
						end: { line: sel.endLine ?? 45, column: 1 },
						text: sel.text,
						selected_at: sel.selected_at,
					}
				: null,
			modified: false,
			lines_total: 200,
		},
	};
}

describe("statusLine", () => {
	// 状态行保持两个字形:哪个编辑器、文件语言。有选区时在后面追加行数——
	// 它说“这条消息带不带选区”,和“在编辑什么”是两件事,不互相顶掉。
	const NVIM = "\ue6ae";
	const TS = "\ue8ca";

	it("connected editor plus the file's language", () => {
		assert.equal(statusLine(state({})), `${NVIM} ${TS}`);
	});

	it("a selection appends its line count to the two glyphs", () => {
		const fresh = state({
			selection: { text: "x", selected_at: Date.now() / 1000 - 10, startLine: 40, endLine: 45 },
		});
		assert.equal(statusLine(fresh), `${NVIM} ${TS} 6L`);
	});

	it("with nowhere else to say it, the status line spells the selection out", () => {
		// 没装 starline:pill 是唯一通道,只写 6L 太干,文件名是这句话一半的信息
		const fresh = state({
			selection: { text: "x", selected_at: Date.now() / 1000 - 10, startLine: 40, endLine: 45 },
		});
		assert.equal(statusLine(fresh, { words: true }), `${NVIM} ${TS} 6 lines selected in main.ts`);
	});

	it("the long form stays short when there is nothing to report", () => {
		assert.equal(statusLine(state({}), { words: true }), `${NVIM} ${TS}`);
	});

	it("an old selection still counts while the editor reports it", () => {
		// issue #13:选完去挑 skill、打字,超过一分钟也还是这条消息要带的选区
		const old = state({
			selection: { text: "x", selected_at: Date.now() / 1000 - 600, startLine: 40, endLine: 45 },
		});
		assert.equal(statusLine(old), `${NVIM} ${TS} 6L`);
	});

	it("unnamed buffer (no file key at all) still shows the editor", () => {
		// nvim 客户端的 nil 会让 file 整个 key 消失,不是 null
		const raw = JSON.parse(
			readFileSync(join(import.meta.dirname, "fixtures", "nvim-unnamed-buffer.json"), "utf-8"),
		);
		assert.equal(statusLine(raw), NVIM);
	});
});

describe("formatContext", () => {
	it("always includes the lightweight block", () => {
		const out = formatContext(state({}));
		assert.match(out, /### IDE Context/);
		assert.match(out, /\*\*File\*\*: `\/tmp\/proj\/main\.ts`/);
		assert.match(out, /\*\*Cursor\*\*: line 42, column 10/);
		assert.match(out, /\*\*Buffer\*\*: 200 lines/);
	});

	it("a table view drops the File line and carries the database summary", () => {
		const grid = {
			...state({ file: null, name: "rooms" }),
			database: {
				data_source: "mwac@localhost",
				schema: "public",
				table: "rooms",
				primary_key: ["id"],
				columns: [
					{ name: "id", type: "int4" },
					{ name: "attributes", type: "jsonb" },
				],
				columns_total: 42,
				foreign_keys: [
					{
						columns: ["building_code"],
						ref_table: "public.buildings",
						ref_columns: ["code"],
						on_delete: "CASCADE",
					},
				],
				filter: "attributes ? 'office_description'",
				row_count: 1200,
				cell: { row: 4, column: "attributes", type: "jsonb", value: '{"a":1}' },
			},
		};

		const out = formatContext(grid);

		// 表视图没有文件,[No Name] 是噪声
		assert.doesNotMatch(out, /\*\*File\*\*/);
		assert.match(out, /\*\*Table\*\*: mwac@localhost \/ public \/ rooms/);
		assert.match(out, /\*\*Primary key\*\*: id/);
		assert.match(out, /\*\*Columns\*\*: id int4 · attributes jsonb \(\+40 more\)/);
		assert.match(
			out,
			/\*\*Foreign keys\*\*: building_code → public\.buildings\(code\) on delete CASCADE/,
		);
		assert.match(out, /\*\*Filter\*\*: attributes \? 'office_description'/);
		assert.match(out, /\*\*Cell\*\*: row 4 of 1200, attributes \(jsonb\) = \{"a":1\}/);
	});

	it("a NULL cell reads as NULL, not as an empty string", () => {
		const grid = {
			...state({ file: null }),
			database: { table: "rooms", cell: { row: 2, column: "notes", value: null } },
		};
		assert.match(formatContext(grid), /\*\*Cell\*\*: row 2, notes = NULL/);
	});

	it("vault-relative file (Obsidian) is resolved against cwd", () => {
		// Obsidian 写的是 vault 相对路径;cwd = vault 根。模型拿到相对路径只会按 pi
		// 的 cwd 拼,所以注入前必须补全(iCloud~md~obsidian vs com~apple~CloudDocs)。
		const out = formatContext(
			state({
				file: "Career/review/career-review-八股-基础与后端.md",
				cwd: "/Users/andy/Library/Mobile Documents/iCloud~md~obsidian/Documents/Vault",
			}),
		);
		assert.match(
			out,
			/\*\*File\*\*: `\/Users\/andy\/Library\/Mobile Documents\/iCloud~md~obsidian\/Documents\/Vault\/Career\/review\/career-review-八股-基础与后端\.md`/,
		);
	});

	it("relative file with a non-absolute cwd stays as-is", () => {
		// 非 FileSystemAdapter 的 vault:cwd 只是 vault 名,无从补全,别硬拼
		const out = formatContext(state({ file: "Notes/foo.md", cwd: "MyVault" }));
		assert.match(out, /\*\*File\*\*: `Notes\/foo\.md`/);
	});

	it("absolute file is never rewritten by cwd", () => {
		const out = formatContext(state({ cwd: "/tmp/somewhere-else" }));
		assert.match(out, /\*\*File\*\*: `\/tmp\/proj\/main\.ts`/);
	});

	it("selection embeds its text with a fence", () => {
		const out = formatContext(state({ selection: { text: "const a = 1;", selected_at: NOW - 5 } }));
		assert.match(out, /\*\*Selection\*\*: lines 40-45/);
		assert.match(out, /```typescript\nconst a = 1;\n```/);
	});

	it("a selection made long ago is still injected while the editor reports it", () => {
		const out = formatContext(state({ selection: { text: "old pick", selected_at: NOW - 3600 } }));
		assert.match(out, /```typescript\nold pick\n```/);
	});

	it("no selection injects no text", () => {
		assert.ok(!formatContext(state({ selection: null })).includes("Selection"));
	});

	it("selection over 2000 chars is truncated", () => {
		const out = formatContext(
			state({ selection: { text: "y".repeat(5000), selected_at: NOW - 5 } }),
		);
		assert.match(out, /\.\.\. \(truncated\)/);
		assert.ok(out.length < 3000);
	});
});

describe("relTime", () => {
	it("formats age buckets", () => {
		assert.equal(relTime(NOW - 2, NOW), "just now");
		assert.equal(relTime(NOW - 30, NOW), "30s ago");
		assert.equal(relTime(NOW - 300, NOW), "5m ago");
		assert.equal(relTime(NOW - 7200, NOW), "2h ago");
	});

	it("clamps future timestamps to just now", () => {
		assert.equal(relTime(NOW + 100, NOW), "just now");
	});
});

describe("pickerRows", () => {
	type Live = Parameters<typeof pickerRows>[0][number];
	const mk = (app: string, pid: number, cwd: string, name: string): Live => ({
		pid,
		cwd,
		timestamp: NOW,
		app,
		argv: [],
		active_buffer: {
			file: `${cwd}/x`,
			name,
			language: null,
			cursor: null,
			selection: null,
			modified: false,
			lines_total: 1,
		},
	});

	const live: Live[] = [
		mk("vscode", 1696, "/tmp/proj", "[No File]"),
		mk("nvim", 432, "/tmp/proj", "[No Name]"),
		mk(
			"obsidian",
			333,
			"/Users/andy/Library/Mobile Documents/iCloud~md~obsidian/Documents/Vault",
			"笔记-模型.md", // CJK 文件名:对齐必须按显示宽度而非 string.length
		),
	];

	/** 每行 relTime 列之前部分的显示宽度(relTime 是最后一列,宽度允许不同) */
	const prefixWidths = (rows: string[]) =>
		rows.map((r, i) => dispWidth(r) - dispWidth(relTime(live[i].timestamp, NOW)));

	it("every row has the same display width up to the activity column", () => {
		const rows = pickerRows(live, null);
		assert.equal(rows.length, 3);
		const ws = prefixWidths(rows);
		assert.ok(
			ws.every((w) => w === ws[0]),
			`misaligned: ${ws}`,
		);
	});

	it("each row carries the editor's mark and readable name", () => {
		const rows = pickerRows(live, null);
		// 与 pill / 气泡同一套字形:图标后面跟产品显示名,不是协议 id。
		assert.ok(rows[0].includes("\uec29 VS Code"), rows[0]);
		assert.ok(rows[1].includes("\ue6ae Neovim"), rows[1]);
		assert.ok(rows[2].includes("\ue6bb Obsidian"), rows[2]);
	});

	it("one app, several products: the product picks the mark and the name", () => {
		const states = [
			{ ...live[1], app: "jetbrains", product: "WebStorm" },
			{ ...live[1], app: "jetbrains", product: "DataGrip" },
		];
		const rows = pickerRows(states, null);
		assert.ok(rows[0].includes("\ue8e4 WebStorm"), rows[0]);
		assert.ok(rows[1].includes("\ue7bd DataGrip"), rows[1]);
	});

	it("the connected marker keeps alignment", () => {
		const rows = pickerRows(live, 432);
		assert.ok(rows[1].startsWith("✓ "));
		assert.ok(rows[0].startsWith("  "));
		const ws = prefixWidths(rows);
		assert.ok(
			ws.every((w) => w === ws[0]),
			`misaligned: ${ws}`,
		);
	});
});

describe("shortDir", () => {
	it("collapses $HOME to ~", () => {
		const home = process.env.HOME;
		assert.ok(home, "HOME must be set for this test");
		assert.equal(shortDir(join(home, "Projects", "fork")), "~/Projects/fork");
	});

	it("keeps the tail of over-long paths", () => {
		const long = `/Users/andy/Library/Mobile Documents/iCloud~md~obsidian/Documents/Vault`;
		const s = shortDir(long, 40);
		assert.ok(s.startsWith("…"));
		assert.ok(s.endsWith("Vault"));
	});

	it("leaves short non-home paths alone", () => {
		assert.equal(shortDir("/tmp/proj"), "/tmp/proj");
	});
});

describe("selectionEntryLine", () => {
	it("formats file, line range and collapsed selection text", () => {
		const line = selectionEntryLine({
			file: "index.ts",
			startLine: 12,
			endLine: 14,
			text: "const x = 1;\n  return x;\n",
		});
		assert.equal(line, "↳ index.ts:12-14 · const x = 1; return x;");
	});

	it("omits the range when lines are unknown (obsidian-style offsets)", () => {
		const line = selectionEntryLine({
			file: "笔记.md",
			startLine: null,
			endLine: null,
			text: "选中的一段",
		});
		assert.equal(line, "↳ 笔记.md · 选中的一段");
	});
});

describe("truncateW", () => {
	it("leaves short strings alone", () => {
		assert.equal(truncateW("abc", 10), "abc");
	});

	it("truncates by display width with an ellipsis", () => {
		const s = truncateW("abcdefghij", 6);
		assert.equal(s, "abcde…");
		assert.equal(dispWidth(s), 6);
	});

	it("counts CJK as double width", () => {
		const s = truncateW("↳ 笔记.md · 选中的一段文字", 12);
		assert.ok(dispWidth(s) <= 12, `too wide: ${dispWidth(s)}`);
		assert.ok(s.endsWith("…"));
	});

	it("handles tiny widths without going negative", () => {
		assert.equal(truncateW("abc", 0), "");
		assert.equal(truncateW("abc", 1), "…");
	});
});

describe("appendSelectionQuote", () => {
	it("appends the line as a blockquote after a blank line", () => {
		assert.equal(appendSelectionQuote("我看看?", "↳ a.ts:1-1 · x"), "我看看?\n\n> ↳ a.ts:1-1 · x");
	});

	it("does NOT escape inline markdown — pi renders user messages with preserveBackslashEscapes, so backslashes would show", () => {
		const out = appendSelectionQuote("q", "↳ a.md:1-1 · **加粗**");
		assert.equal(out, "q\n\n> ↳ a.md:1-1 · **加粗**");
	});

	it("skips the quote when the message has an unclosed code fence", () => {
		const md = "看这个:\n```ts\nconst x = 1;";
		assert.equal(appendSelectionQuote(md, "↳ a.ts:1-1 · x"), md);
	});

	it("still appends when fences are balanced", () => {
		const md = "看这个:\n```ts\nconst x = 1;\n```";
		assert.equal(appendSelectionQuote(md, "↳ a.ts:1-1 · x"), `${md}\n\n> ↳ a.ts:1-1 · x`);
	});
});
