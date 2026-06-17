// Browser Notification Permission Request
if (Notification.permission !== "granted") {
    Notification.requestPermission();
}

const SmartNotify = {
    // 1. In-App Toast (Jo screen ke upar dikhega)
    showToast: (title, message, type = 'info') => {
        const toast = document.createElement('div');
        toast.className = `smart-toast ${type}`;
        toast.innerHTML = `
            <div class="toast-content">
                <strong>${title}</strong>
                <p>${message}</p>
            </div>
        `;
        document.body.appendChild(toast);

        // Remove after 4 seconds
        setTimeout(() => {
            toast.style.animation = 'fadeOut 0.5s forwards';
            setTimeout(() => toast.remove(), 500);
        }, 4000);
    },

    // 2. System Push (Jo lock screen par dikhta hai)
    sendPush: (title, body, icon = 'logo.png') => {
        if (Notification.permission === "granted") {
            new Notification(title, { body, icon });
        }
    }
};

// CSS for Toast (Ise apne style tag mein add karein)
const style = document.createElement('style');
style.innerHTML = `
    .smart-toast {
        position: fixed; top: 20px; right: 20px; z-index: 9999;
        background: #1c1c24; border-left: 4px solid var(--neon-red);
        color: white; padding: 15px 25px; border-radius: 10px;
        box-shadow: 0 10px 30px rgba(0,0,0,0.5); min-width: 250px;
        animation: slideInRight 0.5s ease-out;
    }
    .smart-toast.success { border-left-color: #00ff7f; }
    .smart-toast p { margin: 5px 0 0; font-size: 12px; color: #aaa; }
    @keyframes slideInRight { from { transform: translateX(100%); } to { transform: translateX(0); } }
    @keyframes fadeOut { to { opacity: 0; transform: translateY(-20px); } }
`;
document.head.appendChild(style);