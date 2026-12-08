import React, { createContext, useContext, useEffect, useState } from 'react';
const ACCESS_TOKEN_KEY = 'collabhub_access_token';
const TOKEN_EXPIRY_KEY = 'collabhub_token_expires_at';
const AVATAR_COLORS = ['#4F46E5', '#7C3AED', '#059669', '#DC2626', '#D97706', '#0284C7', '#6D28D9'];
function getInitials(name) {
    return name
        .split(' ')
        .map(n => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);
}
function getAvatarColor(name) {
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
        hash = (hash * 31 + name.charCodeAt(i)) | 0;
    }
    return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}
export function authUserToStudent(user) {
    return {
        id: '__me__',
        name: user.name,
        initials: getInitials(user.name),
        avatarColor: getAvatarColor(user.name),
        branch: user.branch,
        department: 'SMVDU',
        year: user.year,
        skills: user.skills,
        interests: user.interests,
        availability: user.availability,
        contributions: user.contributions,
        problemsSolved: user.problemsSolved,
        collaborations: user.collaborations,
        bio: user.bio,
        email: user.email,
        github: user.github || undefined,
        linkedin: user.linkedin || undefined,
        cgpa: user.cgpa ?? 0,
        location: 'SMVDU',
    };
}
const AuthContext = createContext({
    user: null,
    setUser: () => { },
    updateUser: () => { },
    clearUser: () => { },
    asStudent: () => null,
});
export function AuthProvider({ children }) {
    const [auth, setAuthState] = useState(() => {
        try {
            const user = JSON.parse(localStorage.getItem('collabhub_user') || 'null');
            const token = localStorage.getItem(ACCESS_TOKEN_KEY);
            const expiresAt = Number(localStorage.getItem(TOKEN_EXPIRY_KEY));
            if (!user || !token || !Number.isFinite(expiresAt) || expiresAt <= Date.now() / 1000) {
                localStorage.removeItem('collabhub_user');
                localStorage.removeItem(ACCESS_TOKEN_KEY);
                localStorage.removeItem(TOKEN_EXPIRY_KEY);
                return null;
            }
            return { user, token, expiresAt };
        } catch {
            localStorage.removeItem('collabhub_user');
            localStorage.removeItem(ACCESS_TOKEN_KEY);
            localStorage.removeItem(TOKEN_EXPIRY_KEY);
            return null;
        }
    });
    const user = auth?.user || null;
    const expiresAt = auth?.expiresAt;
    useEffect(() => {
        if (!expiresAt) return undefined;
        const remaining = Math.max(expiresAt * 1000 - Date.now(), 0);
        const timeout = window.setTimeout(() => {
            localStorage.removeItem('collabhub_user');
            localStorage.removeItem(ACCESS_TOKEN_KEY);
            localStorage.removeItem(TOKEN_EXPIRY_KEY);
            setAuthState(null);
        }, remaining);
        return () => window.clearTimeout(timeout);
    }, [expiresAt]);
    function setUser(u, token, expiresAt) {
        if (!u || !token || !expiresAt) {
            clearUser();
            return;
        }
        const nextAuth = { user: u, token, expiresAt };
        setAuthState(nextAuth);
        localStorage.setItem('collabhub_user', JSON.stringify(u));
        localStorage.setItem(ACCESS_TOKEN_KEY, token);
        localStorage.setItem(TOKEN_EXPIRY_KEY, String(expiresAt));
    }
    function updateUser(partial) {
        setAuthState(prev => {
            if (!prev) return null;
            const updatedUser = { ...prev.user, ...partial };
            const updated = { ...prev, user: updatedUser };
            localStorage.setItem('collabhub_user', JSON.stringify(updatedUser));
            return updated;
        });
    }
    function clearUser() {
        setAuthState(null);
        localStorage.removeItem('collabhub_user');
        localStorage.removeItem(ACCESS_TOKEN_KEY);
        localStorage.removeItem(TOKEN_EXPIRY_KEY);
    }
    function asStudent() {
        return user ? authUserToStudent(user) : null;
    }
    return (<AuthContext.Provider value={{ user, setUser, updateUser, clearUser, asStudent }}>
      {children}
    </AuthContext.Provider>);
}
export function useAuth() {
    return useContext(AuthContext);
}
