// Phần dùng chung cho nút xoá nhanh chat (Gemini, ChatGPT...).
// Mỗi trang gọi iffQuickDelete(adapter) với adapter mô tả cách tìm row, nút "...",
// mục "Delete" trong menu và nút xác nhận trong dialog của trang đó.
//
// Mỗi chat (trừ chat ghim) có 2 nút ở bên trái:
//   🗑  Xoá chat này (không hỏi lại)
//   🧹 Xoá tất cả chat bên dưới (hỏi xác nhận 1 lần, bấm lại để dừng)
// Mỗi lần xoá đều làm đúng các bước người dùng vẫn làm bằng tay:
//   "..." -> "Delete" trong menu -> "Delete" trong dialog xác nhận
// Không gọi API riêng của trang, chỉ bấm các nút có sẵn trên giao diện.
//
// adapter = {
//   name:          'Gemini'                       (dùng cho log)
//   settingKey:    'geminiQuickDelete'            (bật/tắt trong popup)
//   rowSelector:   CSS chọn mỗi chat trong thanh bên
//   idAttr:        attribute chứa id chat trên row
//   padCss:        phần sau row trong CSS để chừa chỗ bên trái, vd '> a'
//   stepTimeout:   ms chờ mỗi bước
//   title(row), isPinned(row)
//   menuTrigger(row)       -> nút "..." của row
//   beforeOpen(row)        -> (tuỳ chọn) chuẩn bị trước khi bấm "...", vd giả lập hover
//   findMenuDelete(trigger) -> mục "Delete" trong menu CỦA nút "..." đó (hoặc null)
//   findConfirm(title)     -> nút xác nhận "Delete" trong dialog CỦA chat đó (hoặc null);
//                             dialog của chat khác thì bỏ qua, không bao giờ bấm
// }

function iffQuickDelete(adapter) {
    const SETTINGS = { debugLog: false };
    SETTINGS[adapter.settingKey] = true;

    const ROW_ATTR = 'data-iff-qd';
    const BOX_CLASS = 'iff-qd-box';
    const DELETE_CLASS = 'iff-qd-delete';
    const BULK_CLASS = 'iff-qd-bulk';
    const DELETING_CLASS = 'iff-qd-deleting';
    const BULK_RUNNING_CLASS = 'iff-qd-bulk-running';
    const STEP_TIMEOUT = adapter.stepTimeout || 4000;
    const LOG_PREFIX = '[IFF-' + adapter.name + ']';

    function enabled() {
        return !!SETTINGS[adapter.settingKey];
    }

    function log() {
        if (!SETTINGS.debugLog) {
            return;
        }
        console.log.apply(console, ['%c' + LOG_PREFIX, 'color:#1a73e8;font-weight:bold'].concat(Array.from(arguments)));
    }

    adapter.log = log;

    chrome.storage.local.get(Object.assign({}, SETTINGS), stored => {
        Object.assign(SETTINGS, stored);
        refresh();
    });

    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') {
            return;
        }
        Object.keys(changes).forEach(key => {
            if (key in SETTINGS) {
                SETTINGS[key] = changes[key].newValue;
            }
        });
        refresh();
    });

    // -----------------------------------------------------------------------
    // Giao diện
    // -----------------------------------------------------------------------
    const TRASH_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor">'
        + '<path d="M7 21q-.825 0-1.412-.587Q5 19.825 5 19V6H4V4h5V3h6v1h5v2h-1v13q0 .825-.587 1.413Q17.825 21 17 21Zm10-15H7v13h10ZM9 17h2V8H9Zm4 0h2V8h-2ZM7 6v13Z"/>'
        + '</svg>';
    // Thùng rác + các vạch: "xoá hàng loạt"
    const SWEEP_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor">'
        + '<path d="M15 16h4v2h-4zm0-8h7v2h-7zm0 4h6v2h-6zM3 18c0 1.1.9 2 2 2h6c1.1 0 2-.9 2-2V8H3v10zm2-8h6v8H5zm5-6H6L5 5H2v2h12V5h-3z"/>'
        + '</svg>';
    const STOP_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor">'
        + '<path d="M6 6h12v12H6z"/></svg>';
    const BULK_TITLE = 'Xoá tất cả chat bên dưới chat này';
    const BULK_STOP_TITLE = 'Đang xoá... bấm để dừng';

    function injectStyle() {
        if (document.getElementById('iff-qd-style')) {
            return;
        }
        const row = adapter.rowSelector + '[' + ROW_ATTR + ']';
        const style = document.createElement('style');
        style.id = 'iff-qd-style';
        style.textContent = `
            ${row} { position: relative; }
            /* Chừa chỗ bên trái cho 2 nút. Áp cho cả chat ghim để tiêu đề thẳng hàng */
            ${row} ${adapter.padCss} { padding-left: 64px !important; }
            .${BOX_CLASS} {
                position: absolute; left: 4px; top: 50%; transform: translateY(-50%);
                display: flex; gap: 2px; z-index: 5;
            }
            .${BOX_CLASS} button {
                display: inline-flex; align-items: center; justify-content: center;
                width: 28px; height: 28px; padding: 0; margin: 0;
                border: 0; border-radius: 50%; background: transparent;
                color: inherit; opacity: .6; cursor: pointer;
            }
            .${BOX_CLASS} button:hover { opacity: 1; color: #d93025; background: rgba(217, 48, 37, .1); }
            .${BOX_CLASS} button[disabled] { cursor: progress; opacity: .3; }
            body.${BULK_RUNNING_CLASS} .${BULK_CLASS} { opacity: 1; color: #d93025; }
            ${row}.${DELETING_CLASS} ${adapter.padCss} { opacity: .4; pointer-events: none; }
        `;
        document.head.appendChild(style);
    }

    function makeButton(className, svg, title, onClick) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = className;
        button.title = title;
        button.setAttribute('aria-label', title);
        button.innerHTML = svg;
        // Nút nằm đè lên link của chat -> chặn để không mở chat khi bấm
        ['pointerdown', 'mousedown'].forEach(type => {
            button.addEventListener(type, event => event.stopPropagation());
        });
        button.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            onClick();
        });
        return button;
    }

    function decorateRow(row) {
        row.setAttribute(ROW_ATTR, '1');
        const box = row.querySelector(':scope > .' + BOX_CLASS);

        // Chat đã ghim: không gắn nút, tránh xoá nhầm chat đang giữ lại
        if (adapter.isPinned(row) || !adapter.menuTrigger(row)) {
            if (box) {
                box.remove();
            }
            return;
        }
        if (box) {
            return;
        }

        const newBox = document.createElement('span');
        newBox.className = BOX_CLASS;
        newBox.appendChild(makeButton(DELETE_CLASS, TRASH_SVG,
            'Xoá chat này (không hỏi lại)', () => enqueue(row, generation)));
        const bulk = makeButton(BULK_CLASS, bulkRunning ? STOP_SVG : SWEEP_SVG,
            bulkRunning ? BULK_STOP_TITLE : BULK_TITLE, () => onBulkClick(row));
        newBox.appendChild(bulk);
        row.insertBefore(newBox, row.firstChild);
    }

    function undecorateAll() {
        document.querySelectorAll('.' + BOX_CLASS).forEach(box => box.remove());
        document.querySelectorAll('[' + ROW_ATTR + ']').forEach(row => row.removeAttribute(ROW_ATTR));
    }

    function refresh() {
        if (!enabled()) {
            undecorateAll();
            return;
        }
        const rows = document.querySelectorAll(adapter.rowSelector);
        if (!rows.length || !document.head) {
            return;
        }
        injectStyle();
        rows.forEach(decorateRow);
    }

    // -----------------------------------------------------------------------
    // Hàng đợi: mọi việc xoá (1 chat, hoặc cả vòng lặp "xoá tất cả bên dưới")
    // chạy tuần tự, vì mỗi lần trang chỉ mở được 1 menu / 1 dialog
    // -----------------------------------------------------------------------
    let queue = Promise.resolve();
    // Tăng lên khi bấm dừng -> việc đang chờ / vòng lặp đang chạy với số cũ sẽ dừng
    let generation = 0;
    let bulkRunning = false;

    // Thử lại 1 chat tối đa ATTEMPTS_PER_CHAT lần; vòng lặp dừng hẳn khi
    // MAX_FAILED_IN_A_ROW chat liên tiếp đều hỏng (lỗi hệ thống, không phải lỗi lẻ)
    const ATTEMPTS_PER_CHAT = 3;
    const MAX_FAILED_IN_A_ROW = 3;
    // Nghỉ giữa 2 lần xoá để dialog cũ kịp đóng, danh sách kịp vẽ lại
    const PAUSE_BETWEEN = 800;

    function runInQueue(task) {
        queue = queue.then(task).catch(error => {
            console.warn(LOG_PREFIX + ' lỗi không mong đợi:', error);
        });
        return queue;
    }

    function markDeleting(row, deleting) {
        row.classList.toggle(DELETING_CLASS, deleting);
        const button = row.querySelector('.' + DELETE_CLASS);
        if (button) {
            button.disabled = deleting;
        }
    }

    // Dọn sau khi 1 lần xoá lỗi: đóng dialog/menu còn mở
    function cleanupAfterError() {
        if (adapter.cancelDialog) {
            adapter.cancelDialog();
        }
        pressEscape();
    }

    // Xoá 1 chat, tự thử lại khi lỗi. Trả về true nếu xoá được.
    async function deleteWithRetry(row, gen) {
        const id = row.getAttribute(adapter.idAttr);
        const title = adapter.title(row);
        for (let attempt = 1; attempt <= ATTEMPTS_PER_CHAT; attempt++) {
            if (gen !== generation) {
                return false;
            }
            const liveRow = findRow(id) || row;
            if (!document.contains(liveRow)) {
                return true; // đã biến mất -> coi như xong
            }
            markDeleting(liveRow, true);
            try {
                await deleteRow(liveRow, title);
                return true;
            } catch (error) {
                log('lần ' + attempt + '/' + ATTEMPTS_PER_CHAT + ' lỗi: "' + title + '" - ' + error.message);
                cleanupAfterError();
                markDeleting(liveRow, false);
                if (attempt === ATTEMPTS_PER_CHAT) {
                    console.warn(LOG_PREFIX + ' bỏ qua sau ' + ATTEMPTS_PER_CHAT + ' lần thử: "' + title + '" - ' + error.message);
                    return false;
                }
                await sleep(1500);
            }
        }
        return false;
    }

    function cancelAll(why) {
        generation++;
        log('dừng xoá (' + why + ')');
        document.querySelectorAll('.' + DELETING_CLASS).forEach(row => markDeleting(row, false));
        setBulkRunning(false);
    }

    // Nút 🗑: xoá 1 chat
    function enqueue(row, gen) {
        if (row.classList.contains(DELETING_CLASS)) {
            return;
        }
        markDeleting(row, true);
        runInQueue(async () => {
            if (gen !== generation) {
                markDeleting(row, false);
                return;
            }
            await deleteWithRetry(row, gen);
        });
    }

    // -----------------------------------------------------------------------
    // Nút 🧹: vòng lặp xoá lần lượt mọi chat bên dưới
    // -----------------------------------------------------------------------
    function setBulkRunning(running, progress) {
        bulkRunning = running;
        document.body.classList.toggle(BULK_RUNNING_CLASS, running);
        document.querySelectorAll('.' + BULK_CLASS).forEach(button => {
            button.innerHTML = running ? STOP_SVG : SWEEP_SVG;
            button.title = running ? BULK_STOP_TITLE + (progress ? ' (' + progress + ')' : '') : BULK_TITLE;
        });
    }

    function rowsBelow(row, skipIds) {
        return Array.from(document.querySelectorAll(adapter.rowSelector)).filter(other =>
            other !== row
            && (row.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING)
            && !adapter.isPinned(other)
            && !(skipIds && skipIds.has(other.getAttribute(adapter.idAttr))));
    }

    function onBulkClick(row) {
        // Đang xoá hàng loạt -> bấm lần nữa là dừng
        if (bulkRunning) {
            cancelAll('người dùng bấm dừng');
            return;
        }

        const title = adapter.title(row);
        const below = rowsBelow(row);
        if (!below.length) {
            window.alert('Không có chat nào (chưa ghim) bên dưới "' + title + '".');
            return;
        }
        const ok = window.confirm('Xoá TẤT CẢ chat bên dưới "' + title + '"?\n\n'
            + 'Hiện có ' + below.length + ' chat đang hiện bên dưới. Nếu trang tải thêm chat cũ hơn trong lúc xoá thì cũng xoá luôn.\n'
            + 'Chat ghim sẽ được giữ lại. Không thể hoàn tác. Bấm lại nút này để dừng.');
        if (!ok) {
            return;
        }

        const anchorId = row.getAttribute(adapter.idAttr);
        const gen = generation;
        setBulkRunning(true);
        runInQueue(() => bulkLoop(row, anchorId, title, gen));
    }

    async function bulkLoop(anchorRow, anchorId, anchorTitle, gen) {
        log('bắt đầu vòng lặp xoá các chat bên dưới "' + anchorTitle + '"');
        const skipped = new Set(); // chat thử 3 lần vẫn lỗi -> bỏ qua, không thử lại nữa
        let deleted = 0;
        let failedInARow = 0;

        while (gen === generation) {
            // Mỗi vòng tìm lại từ đầu: trang có thể đã vẽ lại hoặc tải thêm chat
            const anchor = findRow(anchorId) || anchorRow;
            if (!document.contains(anchor)) {
                console.warn(LOG_PREFIX + ' không còn thấy chat mốc "' + anchorTitle + '", dừng');
                break;
            }
            const next = rowsBelow(anchor, skipped)[0];
            if (!next) {
                break;
            }

            const id = next.getAttribute(adapter.idAttr);
            const ok = await deleteWithRetry(next, gen);
            if (gen !== generation) {
                break;
            }
            if (ok) {
                deleted++;
                failedInARow = 0;
                setBulkRunning(true, 'đã xoá ' + deleted);
                log('đã xoá ' + deleted + ' chat');
            } else {
                skipped.add(id);
                failedInARow++;
                if (failedInARow >= MAX_FAILED_IN_A_ROW) {
                    console.warn(LOG_PREFIX + ' ' + MAX_FAILED_IN_A_ROW + ' chat liên tiếp xoá không được, dừng vòng lặp');
                    break;
                }
            }
            await sleep(PAUSE_BETWEEN);
        }

        const stoppedByUser = gen !== generation;
        log('vòng lặp kết thúc: đã xoá ' + deleted + ', bỏ qua ' + skipped.size + (stoppedByUser ? ' (người dùng dừng)' : ''));
        if (!stoppedByUser) {
            setBulkRunning(false);
            if (skipped.size) {
                window.alert('Đã xoá ' + deleted + ' chat. Có ' + skipped.size + ' chat xoá không được (xem Console, lọc "' + LOG_PREFIX + '").');
            }
        }
    }

    function sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    // Chờ tới khi find() trả về phần tử (kiểm tra mỗi 100ms)
    async function waitFor(find, what) {
        const start = Date.now();
        while (Date.now() - start < STEP_TIMEOUT) {
            const found = find();
            if (found) {
                return found;
            }
            await sleep(100);
        }
        throw new Error('không thấy ' + what + ' sau ' + STEP_TIMEOUT + 'ms');
    }

    function pressEscape() {
        const init = { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true };
        (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', init));
        document.dispatchEvent(new KeyboardEvent('keydown', init));
    }

    function findRow(id) {
        return id ? document.querySelector(adapter.rowSelector + '[' + adapter.idAttr + '="' + id + '"]') : null;
    }

    async function deleteRow(row, title) {
        const id = row.getAttribute(adapter.idAttr);
        log('bắt đầu xoá: "' + title + '"', id);

        // Row có thể đã bị trang dựng lại -> tìm lại theo id
        const liveRow = findRow(id) || row;
        if (!document.contains(liveRow)) {
            log('chat không còn trong danh sách, bỏ qua: "' + title + '"');
            return;
        }

        // 1. Mở menu "..."
        const trigger = adapter.menuTrigger(liveRow);
        if (!trigger) {
            throw new Error('không thấy nút "..."');
        }
        if (adapter.beforeOpen) {
            adapter.beforeOpen(liveRow, trigger);
        }
        trigger.click();

        // 2. Bấm "Delete" trong menu
        const menuDelete = await waitFor(() => adapter.findMenuDelete(trigger), 'mục "Delete" trong menu');
        log('bấm "Delete" trong menu');
        menuDelete.click();

        // 3. Bấm "Delete" trong dialog xác nhận
        const confirm = await waitFor(() => adapter.findConfirm(title), 'nút "Delete" trong dialog xác nhận');
        log('bấm xác nhận "Delete"');
        confirm.click();

        // 4. Chờ chat biến khỏi danh sách rồi mới xoá chat kế tiếp
        await waitFor(() => id ? !findRow(id) : !document.contains(liveRow), 'chat biến khỏi danh sách');
        log('đã xoá: "' + title + '"');
    }

    // -----------------------------------------------------------------------
    // Danh sách chat được trang vẽ lại liên tục (cuộn, tải thêm...) -> gắn lại nút
    // -----------------------------------------------------------------------
    let refreshTimer = null;

    function scheduleRefresh() {
        if (refreshTimer) {
            return;
        }
        refreshTimer = setTimeout(() => {
            refreshTimer = null;
            refresh();
        }, 200);
    }

    new MutationObserver(scheduleRefresh).observe(document.documentElement, {
        childList: true,
        subtree: true
    });
}

// Tiện ích cho adapter
function iffQdIsVisible(el) {
    return !!el && el.getClientRects().length > 0;
}

function iffQdText(el) {
    return (el.textContent || '').replace(/\s+/g, ' ').trim();
}
