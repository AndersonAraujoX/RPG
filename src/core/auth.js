// =================================================================================
// Global Functions for HTML 'onclick' events
// These must be in the global scope to be accessible from the HTML.
// =================================================================================

const AUTH_ERROR_MESSAGES = {
    'auth/invalid-email': 'E-mail inválido. Verifique o formato informado.',
    'auth/user-not-found': 'Nenhuma conta encontrada com este e-mail.',
    'auth/wrong-password': 'Senha incorreta. Tente novamente.',
    'auth/invalid-credential': 'E-mail ou senha inválidos.',
    'auth/email-already-in-use': 'Este e-mail já está cadastrado.',
    'auth/weak-password': 'Senha fraca: use pelo menos 6 caracteres.',
    'auth/too-many-requests': 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.',
    'auth/network-request-failed': 'Falha de rede. Verifique sua conexão com a internet.',
    'auth/popup-blocked': 'O navegador bloqueou o pop-up de login. Redirecionando...',
    'auth/popup-closed-by-user': 'A janela de login foi fechada antes da conclusão.',
    'auth/cancelled-popup-request': 'Solicitação de login cancelada.'
};

/**
 * Traduz códigos de erro do Firebase Auth para mensagens amigáveis em português.
 * @param {*} error
 * @returns {string}
 */
function translateAuthError(error) {
    if (!error) return 'Ocorreu um erro desconhecido na autenticação.';
    const code = String(error.code || '');
    if (AUTH_ERROR_MESSAGES[code]) return AUTH_ERROR_MESSAGES[code];
    return error.message || 'Falha na autenticação.';
}

function showAuthFeedback(message, isError = true) {
    const feedbackEl = typeof document !== 'undefined' ? document.getElementById('auth-feedback') : null;
    if (feedbackEl) {
        feedbackEl.textContent = message;
        feedbackEl.classList.remove('hidden');
        feedbackEl.setAttribute('data-state', isError ? 'error' : 'info');
        return;
    }
    if (typeof alert === 'function') {
        alert(message);
    }
}

/**
 * Initiates the Google Sign-In process (with redirect fallback if popup is blocked).
 */
function signInWithGoogle() {
    if (typeof firebase === 'undefined' || !firebase.apps || !firebase.apps.length) {
        console.error("Firebase is not initialized. Cannot sign in with Google.");
        showAuthFeedback("Erro de configuração: A conexão com os serviços de autenticação falhou.");
        return;
    }
    const provider = new firebase.auth.GoogleAuthProvider();
    firebase.auth().signInWithPopup(provider)
        .then(() => {
            window.location.href = window.location.pathname.includes('/public/') ? '../index.html' : 'index.html';
        })
        .catch((error) => {
            console.error("Google Sign-In Error:", error);
            if (error && error.code === 'auth/popup-blocked' && typeof firebase.auth().signInWithRedirect === 'function') {
                showAuthFeedback(translateAuthError(error), false);
                firebase.auth().signInWithRedirect(provider);
                return;
            }
            if (error && error.code === 'auth/cancelled-popup-request') {
                console.log("Popup request cancelled.");
                return;
            }
            showAuthFeedback("Ocorreu um erro durante o login com o Google: " + translateAuthError(error));
        });
}

/**
 * Signs the current user out.
 */
function signOut() {
    if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length) {
        return firebase.auth().signOut()
            .then(() => {
                console.log("Usuário deslogado com sucesso.");
                const userInfoDiv = document.getElementById('user-info');
                const loginLink = document.getElementById('login-link');
                if (userInfoDiv) {
                    userInfoDiv.style.display = 'none';
                    userInfoDiv.classList.add('hidden');
                }
                if (loginLink) {
                    loginLink.style.display = '';
                    loginLink.classList.remove('hidden');
                }
                window.location.reload();
            })
            .catch((error) => {
                console.error("Erro ao fazer logout:", error);
                showAuthFeedback("Erro ao fazer logout: " + translateAuthError(error));
            });
    } else {
        console.warn("Firebase não inicializado para logout.");
        return Promise.resolve();
    }
}


// =================================================================================
// Main Application Logic
// =================================================================================

document.addEventListener('DOMContentLoaded', function () {
    if (typeof firebase === 'undefined' || !firebase.apps || !firebase.apps.length) {
        console.warn("Firebase não inicializado. O portal funcionará normalmente em modo visitante/offline.");
        return;
    }

    const auth = firebase.auth();

    const userInfoDiv = document.getElementById('user-info');
    const userEmailSpan = document.getElementById('user-email');
    const loginLink = document.getElementById('login-link');
    const logoutButton = document.getElementById('logout-button');

    if (logoutButton) {
        logoutButton.addEventListener('click', function (e) {
            e.preventDefault();
            signOut();
        });
    }

    const loginView = document.getElementById('login-view');
    const signupView = document.getElementById('signup-view');
    const showSignupLink = document.getElementById('show-signup');
    const showLoginLink = document.getElementById('show-login');

    const emailInput = document.getElementById('email-input');
    const passwordInput = document.getElementById('password-input');
    const loginButton = document.getElementById('login-button');
    const googleLoginButton = document.getElementById('google-login-button');

    const signupEmailInput = document.getElementById('signup-email-input');
    const signupPasswordInput = document.getElementById('signup-password-input');
    const signupConfirmPasswordInput = document.getElementById('signup-confirm-password-input');
    const signupButton = document.getElementById('signup-button');

    auth.onAuthStateChanged(function (user) {
        if (user) {
            if (window.location.pathname.endsWith('login.html') || window.location.pathname.endsWith('login.html/')) {
                window.location.href = window.location.pathname.includes('/public/') ? '../index.html' : 'index.html';
                return;
            }
            if (loginLink) {
                loginLink.style.display = 'none';
                loginLink.classList.add('hidden');
            }
            if (userInfoDiv) {
                userInfoDiv.style.display = 'flex';
                userInfoDiv.classList.remove('hidden');
                if (userEmailSpan) {
                    userEmailSpan.textContent = user.email;
                    if (typeof firebase !== 'undefined' && firebase.firestore) {
                        firebase.firestore().collection('users').doc(user.uid).get()
                            .then(doc => {
                                if (doc.exists && doc.data().nickname) {
                                    userEmailSpan.textContent = `${doc.data().nickname} (${user.email})`;
                                }
                            }).catch(err => console.log("Profile not found or error:", err));
                    }
                }
            }
        } else {
            if (loginLink) {
                loginLink.style.display = '';
                loginLink.classList.remove('hidden');
            }
            if (userInfoDiv) {
                userInfoDiv.style.display = 'none';
                userInfoDiv.classList.add('hidden');
            }
            if (userEmailSpan) {
                userEmailSpan.textContent = '';
            }
        }
    });

    if (loginView) {
        if (showSignupLink && signupView) {
            showSignupLink.addEventListener('click', (e) => {
                e.preventDefault();
                loginView.style.display = 'none';
                signupView.style.display = 'block';
            });
        }

        if (showLoginLink && signupView) {
            showLoginLink.addEventListener('click', (e) => {
                e.preventDefault();
                loginView.style.display = 'block';
                signupView.style.display = 'none';
            });
        }

        if (loginButton && emailInput && passwordInput) {
            loginButton.addEventListener('click', () => {
                const email = emailInput.value.trim();
                const password = passwordInput.value;
                if (!email || !password) {
                    showAuthFeedback("Por favor, preencha o e-mail e a senha.");
                    return;
                }
                auth.signInWithEmailAndPassword(email, password)
                    .catch((error) => {
                        console.error("Email Login Error:", error);
                        showAuthFeedback("Falha no login: " + translateAuthError(error));
                    });
            });
        }

        if (signupButton && signupEmailInput && signupPasswordInput && signupConfirmPasswordInput) {
            signupButton.addEventListener('click', () => {
                const email = signupEmailInput.value.trim();
                const password = signupPasswordInput.value;
                const confirmPassword = signupConfirmPasswordInput.value;

                if (password !== confirmPassword) {
                    showAuthFeedback("As senhas não coincidem.");
                    return;
                }
                if (!email || !password) {
                    showAuthFeedback("Por favor, preencha todos os campos para se registrar.");
                    return;
                }
                auth.createUserWithEmailAndPassword(email, password)
                    .catch((error) => {
                        console.error("Signup Error:", error);
                        showAuthFeedback("Falha no registro: " + translateAuthError(error));
                    });
            });
        }

        if (googleLoginButton) {
            googleLoginButton.addEventListener('click', signInWithGoogle);
        }
    }
});
