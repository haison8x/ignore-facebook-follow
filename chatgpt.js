// ChatGPT: nút xoá nhanh chat ở thanh bên trái. Logic chung nằm ở quick-delete.js
// (manifest nạp quick-delete.js trước file này).
//   Row:    <div data-sidebar-archive-chatgpt-id="<id>" aria-label="<tiêu đề>" role="group">
//   "...":  button[aria-label="Chat actions"]  -> mở popover menu native:
//           commandfor = id khung popover, aria-controls = id khung chứa mục menu
//   Ghim:   row có nút aria-label="Unpin chat"
//   Dialog: "Delete chat?" / "This will permanently delete <tiêu đề>. This can't be undone."
//           [x] Also delete files uploaded or created in this chat
//           [Cancel] [Delete chat]
//
// AN TOÀN: header trang cũng có menu "Chat options" với mục Delete, nhưng menu
// đó xoá CHAT ĐANG MỞ. Vì vậy:
//   - chỉ tìm "Delete" trong đúng menu mà nút "..." của row trỏ tới;
//   - chỉ bấm xác nhận khi dialog nhắc đúng tiêu đề chat cần xoá, nếu không
//     thì bấm Cancel và dừng.

const IFF_CHATGPT_DELETE_TEXTS = ['Delete', 'Delete chat'];

function iffChatgptIsDeleteText(el) {
    return IFF_CHATGPT_DELETE_TEXTS.includes(iffQdText(el));
}

function iffChatgptIsOpen(popover) {
    try {
        if (popover.matches(':popover-open')) {
            return true;
        }
    } catch (error) {
        // trình duyệt không hỗ trợ :popover-open -> dựa vào việc có hiện hay không
    }
    return iffQdIsVisible(popover);
}

function iffChatgptVisibleDialogs() {
    return Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open]'))
        .filter(iffQdIsVisible);
}

function iffChatgptDialogButtons(dialog) {
    return Array.from(dialog.querySelectorAll('button')).filter(button =>
        !button.disabled && button.getAttribute('aria-disabled') !== 'true');
}

const iffChatgptAdapter = {
    name: 'ChatGPT',
    settingKey: 'chatgptQuickDelete',
    rowSelector: 'div[data-sidebar-archive-chatgpt-id]',
    idAttr: 'data-sidebar-archive-chatgpt-id',
    padCss: '> div:first-of-type',
    stepTimeout: 6000,

    title(row) {
        return row.getAttribute('aria-label') || row.getAttribute('data-sidebar-archive-chatgpt-id') || '(không rõ)';
    },

    isPinned(row) {
        return !!row.querySelector('button[aria-label="Unpin chat"]');
    },

    menuTrigger(row) {
        return row.querySelector('button[aria-label="Chat actions"]');
    },

    // Nút "..." chỉ hiện khi rê chuột -> giả lập rê chuột vào row trước khi bấm
    beforeOpen(row) {
        ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'pointermove', 'mousemove'].forEach(type => {
            const Ctor = type.indexOf('pointer') === 0 && window.PointerEvent ? PointerEvent : MouseEvent;
            row.dispatchEvent(new Ctor(type, { bubbles: true, cancelable: true, view: window }));
        });
    },

    findMenuDelete(trigger) {
        // Chỉ xét menu CỦA nút "..." này, không bao giờ tìm menu khác trên trang
        const popoverId = trigger.getAttribute('commandfor');
        const itemsId = trigger.getAttribute('aria-controls');
        const popover = popoverId && document.getElementById(popoverId);
        const items = itemsId && document.getElementById(itemsId);
        const menu = items || popover;
        if (!menu) {
            return null;
        }
        if (popover && !iffChatgptIsOpen(popover)) {
            return null;
        }
        if (!popover && trigger.getAttribute('aria-expanded') !== 'true') {
            return null;
        }

        const candidates = Array.from(menu.querySelectorAll('[role="menuitem"], button, [data-testid="delete-chat-menu-item"]'));
        const found = candidates.find(item =>
            item.getAttribute('data-testid') === 'delete-chat-menu-item' || iffChatgptIsDeleteText(item));
        if (found) {
            this.log('mục Delete nằm trong menu #' + (itemsId || popoverId));
        }
        return found || null;
    },

    findConfirm(title) {
        for (const dialog of iffChatgptVisibleDialogs()) {
            // Dialog của lần xoá trước có thể còn đang mờ dần -> bỏ qua dialog đang đóng
            if (dialog.closest('[data-state="closed"]')) {
                continue;
            }
            const confirm = iffChatgptDialogButtons(dialog).find(button =>
                button.getAttribute('data-testid') === 'delete-conversation-confirm-button' || iffChatgptIsDeleteText(button));
            if (!confirm) {
                continue;
            }
            // Dialog phải nhắc đúng chat cần xoá: "This will permanently delete <tiêu đề>."
            // Dialog của chat khác: KHÔNG bấm, bỏ qua và chờ tiếp (hết giờ thì báo lỗi)
            if (iffQdText(dialog).indexOf(title) === -1) {
                continue;
            }
            this.log('dialog đúng chat, bấm "' + iffQdText(confirm) + '"');
            return confirm;
        }
        return null;
    },

    // Khi có lỗi: bấm Cancel nếu dialog xoá đang mở, để không bị bỏ lửng
    cancelDialog() {
        for (const dialog of iffChatgptVisibleDialogs()) {
            const cancel = iffChatgptDialogButtons(dialog).find(button => iffQdText(button) === 'Cancel');
            if (cancel) {
                cancel.click();
            }
        }
    }
};

iffQuickDelete(iffChatgptAdapter);
