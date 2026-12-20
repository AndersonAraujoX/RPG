const firebaseConfig = {
    apiKey: "AIzaSyDzdmWbibdIDwd1VkgOzne1Nd8l4WVBDXw",
    authDomain: "rpg---mesa.firebaseapp.com",
    projectId: "rpg---mesa",
    storageBucket: "rpg---mesa.firebasestorage.app",
    messagingSenderId: "724621847047",
    appId: "1:724621847047:web:cb561e9792b26b80ab98a2"
};

// Initialize Firebase safely (tolerates offline/AdBlock environments)
try {
    if (typeof firebase !== 'undefined' && firebase && firebase.apps && !firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
    }
} catch (err) {
    console.warn('[legado/firebase-config] Firebase indisponível, operando em Modo Local:', err && err.message ? err.message : err);
}
