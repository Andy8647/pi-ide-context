/**
 * nvim 端的回归测试:真的起一个 headless nvim 喂键,读它写出的状态文件。
 *
 * - issue #11:`GVkd` 删掉最后两行时,退出 visual 的 ModeChanged 在删除之后才跑,
 *   `'<`/`'>` 还指着已删掉的行。之前 `capture_selection` 对着空 list 取 `#last`,
 *   报 `attempt to get length of local 'last' (a nil value)`,顺手跳过了写状态。
 * - 选区不再按时间过期,所以 nvim 端要自己说清「退出 visual 后还选不选着」:
 *   Esc 后原地不动算选着,光标一挪、内容一改就不算。
 *
 * 没有 nvim 的机器上整组跳过(CI 的 ubuntu runner 默认没有)。
 */

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

const REPO = join(import.meta.dirname, "..");

function nvimAvailable(): boolean {
	try {
		execFileSync("nvim", ["--version"], { stdio: "ignore" });
		return true;
	} catch {
		return false;
	}
}

const available = nvimAvailable();

/** 在 3 行 buffer 里从第 1 行开头执行 `steps`(Lua),返回 nvim 写出的状态 */
function run(steps: string) {
	const script = `
vim.opt.runtimepath:append(${JSON.stringify(REPO)})
vim.o.swapfile = false
local mod = require("pi-ide")
mod.setup()
local buf = vim.api.nvim_get_current_buf()
vim.api.nvim_buf_set_lines(buf, 0, -1, false, { "aaa", "bbb", "ccc" })
vim.api.nvim_win_set_cursor(0, { 1, 0 })
local function keys(s) vim.api.nvim_feedkeys(vim.api.nvim_replace_termcodes(s, true, false, true), "x", false) end
${steps}
mod.flush()
-- VimLeavePre 会把状态文件删掉,所以在这里读出来交给测例
local dir = (os.getenv("XDG_RUNTIME_DIR") or "/tmp") .. "/pi-ide"
local f = io.open(dir .. "/" .. vim.fn.getpid() .. ".json", "r")
print("STATE " .. (f and f:read("*a") or "MISSING"))
if f then f:close() end
`;
	const dir = mkdtempSync(join(tmpdir(), "pi-ide-nvim-"));
	try {
		const file = join(dir, "run.lua");
		writeFileSync(file, script);
		const result = spawnSync("nvim", ["--headless", "-u", "NONE", "-l", file], {
			encoding: "utf-8",
			// 状态目录隔离,别去碰真实的 /tmp/pi-ide
			env: { ...process.env, XDG_RUNTIME_DIR: dir },
		});
		assert.equal(result.status, 0, result.stderr);
		// headless nvim 的 `print` 走 stderr,两个流一起看
		const printed = `${result.stdout}${result.stderr}`;
		assert.doesNotMatch(printed, /attempt to get length/);
		const raw = /STATE (.+)/.exec(printed)?.[1];
		assert.ok(raw && raw !== "MISSING", `state file was not written: ${printed}`);
		return JSON.parse(raw).active_buffer;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

describe("nvim: which selection the state file reports", { skip: !available }, () => {
	it("reports the selection while still in visual mode", () => {
		assert.equal(run(`keys("Vj")`).selection?.text, "aaa\nbbb");
	});

	it("keeps it after Esc while the cursor stays put", () => {
		assert.equal(run(`keys("Vj<Esc>")`).selection?.text, "aaa\nbbb");
	});

	it("drops it once the cursor moves away", () => {
		assert.equal(run(`keys("Vj<Esc>j")`).selection, null);
	});

	it("drops it once the text changes", () => {
		const buffer = run(`keys("Vj<Esc>")
vim.api.nvim_buf_set_lines(buf, 2, 3, false, { "ddd" })`);
		assert.equal(buffer.selection, null);
	});

	it("drops lines a visual delete just removed", () => {
		// Vjd 不越界:marks 还指着第 1、2 行,但那两行已经是删除后的新内容了
		const buffer = run(`keys("Vjd")`);
		assert.equal(buffer.selection, null);
		assert.equal(buffer.lines_total, 1);
	});

	it("writes a state file after GVkd instead of failing in ModeChanged", () => {
		// issue #11:删完之后本来就没有选区,状态文件也不该还挂着一个
		const buffer = run(`vim.api.nvim_win_set_cursor(0, { 1, 0 })
keys("GVkd")`);
		assert.equal(buffer.selection, null);
		assert.equal(buffer.lines_total, 1);
	});
});
