// sw.js - Background listener
self.addEventListener('push', function(event) {
    const data = event.data ? event.data.json() : { 
        title: 'New Update', 
        body: 'Check your Smart Core app for updates!' 
    };

    const options = {
        body: data.body,
        icon: '/favicon.svg',
        badge: '/favicon.svg',
        vibrate: [200, 100, 200],
        data: { url: data.url || '/' } // Notification pe click karke kahan jana hai
    };

    event.waitUntil(
        self.registration.showNotification(data.title, options)
    );
});

// Notification click hone par open karein
self.addEventListener('notificationclick', function(event) {
    event.notification.close();
    event.waitUntil(
        clients.openWindow(event.notification.data.url)
    );
});