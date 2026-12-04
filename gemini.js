// Gemini: nút xoá nhanh chat ở thanh bên trái. Logic chung nằm ở quick-delete.js
// (manifest nạp quick-delete.js trước file này).
//   Row:      <gem-nav-list-item data-test-id="conversation" data-conversation-id="c_...">
//   "...":    [data-test-id="actions-menu-button"] button
//   Menu:     .cdk-overlay-container [data-test-id="delete-button"]
//   Dialog:   <mat-dialog-container> ... <mat-dialog-actions> nút "Delete"

iffQuickDelete({
    name: 'Gemini',
    settingKey: 'geminiQuickDelete',
    rowSelector: 'gem-nav-list-item[data-test-id="conversation"]',
    idAttr: 'data-conversation-id',
    padCss: '> a',
    stepTimeout: 4000,

    title(row) {
        const link = row.querySelector('a[aria-label]');
        return (link && link.getAttribute('aria-label')) || row.getAttribute('data-conversation-id') || '(không rõ)';
    },

    isPinned(row) {
        return !!row.querySelector('[fonticonname="push_pin"], [aria-label="Pinned chat"]');
    },

    menuTrigger(row) {
        return row.querySelector('[data-test-id="actions-menu-button"] button')
            || row.querySelector('[data-test-id="actions-menu-button"]');
    },

    findMenuDelete() {
        const buttons = document.querySelectorAll('.cdk-overlay-container [data-test-id="delete-button"]');
        return Array.from(buttons).find(iffQdIsVisible) || null;
    },

    findConfirm() {
        const dialogs = Array.from(document.querySelectorAll('mat-dialog-container, [role="dialog"]')).filter(iffQdIsVisible);
        for (const dialog of dialogs) {
            const buttons = Array.from(dialog.querySelectorAll('mat-dialog-actions button, [mat-dialog-actions] button'));
            // Nút "Delete" theo chữ; nếu giao diện không phải tiếng Anh thì lấy nút
            // được focus mặc định (cdkfocusinitial), chính là nút xác nhận
            const byText = buttons.find(button => iffQdText(button) === 'Delete');
            const byFocus = dialog.querySelector('[cdkfocusinitial] button');
            const confirm = byText || byFocus;
            if (confirm && confirm.getAttribute('aria-disabled') !== 'true' && !confirm.disabled) {
                return confirm;
            }
        }
        return null;
    }
});
