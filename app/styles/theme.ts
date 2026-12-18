
import { createTheme, ThemeOptions } from '@mui/material/styles';

type Mode = 'light' | 'dark';
type Direction = 'ltr' | 'rtl';

// Common settings
const baseTheme: ThemeOptions = {
    typography: {
        fontFamily: "'Heebo', 'Inter', 'Assistant', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'Cantarell', 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif",
        h1: { fontWeight: 700, letterSpacing: '-0.02em' },
        h2: { fontWeight: 700, letterSpacing: '-0.02em' },
        h3: { fontWeight: 700, letterSpacing: '-0.015em' },
        h4: { fontWeight: 700, letterSpacing: '-0.01em' },
        h5: { fontWeight: 600 },
        h6: { fontWeight: 600 },
        button: { textTransform: 'none', fontWeight: 600, letterSpacing: '0.01em' },
    },
    shape: {
        borderRadius: 12,
    },
    components: {
        MuiButton: {
            styleOverrides: {
                root: {
                    borderRadius: 10,
                    boxShadow: 'none',
                    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                    '&:hover': {
                        boxShadow: 'none',
                    },
                    '&.MuiButton-containedPrimary': {
                        background: 'var(--n-primary)',
                        color: 'var(--n-primary-foreground)',
                        '&:hover': {
                            background: 'var(--n-primary-hover)',
                        },
                    },
                },
            },
        },
        MuiCard: {
            styleOverrides: {
                root: {
                    backgroundImage: 'none',
                    borderRadius: 22,
                    border: '1px solid transparent',
                    backgroundColor: 'var(--n-bg-surface)',
                    boxShadow: 'none',
                },
            },
        },
        MuiPaper: {
            styleOverrides: {
                root: {
                    backgroundImage: 'none',
                    backgroundColor: 'var(--n-bg-surface)',
                },
            },
        },
        MuiOutlinedInput: {
            styleOverrides: {
                root: {
                    borderRadius: 10,
                    '&:hover .MuiOutlinedInput-notchedOutline': {
                        borderColor: 'var(--n-border-hover)',
                    },
                    '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                        borderWidth: 1,
                        boxShadow: '0 0 0 3px rgb(134 132 125 / 0.25)',
                    },
                },
                notchedOutline: {
                    borderColor: 'var(--n-border)',
                    transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
                },
            },
        },
        MuiChip: {
            styleOverrides: {
                root: {
                    borderRadius: 8,
                    fontWeight: 600,
                },
            },
        },
        MuiTooltip: {
            styleOverrides: {
                tooltip: {
                    borderRadius: 8,
                    fontWeight: 500,
                    fontSize: '0.75rem',
                    padding: '6px 10px',
                    backgroundColor: 'var(--n-zinc-800)',
                    boxShadow: 'var(--n-shadow-md)',
                },
                arrow: {
                    color: 'var(--n-zinc-800)',
                },
            },
        },
        MuiMenu: {
            styleOverrides: {
                paper: {
                    borderRadius: 12,
                    border: '1px solid var(--n-border)',
                    boxShadow: 'var(--n-shadow-lg)',
                    marginTop: 4,
                },
                list: {
                    padding: 6,
                },
            },
        },
        MuiMenuItem: {
            styleOverrides: {
                root: {
                    borderRadius: 8,
                    margin: '1px 0',
                    transition: 'background-color 0.15s ease',
                },
            },
        },
        MuiTab: {
            styleOverrides: {
                root: {
                    textTransform: 'none',
                    fontWeight: 600,
                },
            },
        },
        MuiLinearProgress: {
            styleOverrides: {
                root: {
                    borderRadius: 9999,
                },
                bar: {
                    borderRadius: 9999,
                },
            },
        },
        MuiTableCell: {
            styleOverrides: {
                root: {
                    borderBottom: '1px solid var(--n-border)',
                },
                head: {
                    fontWeight: 700,
                    fontSize: '0.75rem',
                    backgroundColor: 'var(--n-bg-surface-alt)',
                    color: 'var(--n-text-secondary)',
                },
            },
        },
        MuiDialog: {
            styleOverrides: {
                paper: {
                    borderRadius: 20,
                    boxShadow: 'var(--n-shadow-xl)',
                    border: '1px solid var(--n-border)',
                },
            },
        },
        MuiBackdrop: {
            styleOverrides: {
                root: {
                    backgroundColor: 'rgba(8, 9, 10, 0.6)',
                    backdropFilter: 'blur(4px)',
                    '&.MuiBackdrop-invisible': {
                        backgroundColor: 'transparent',
                        backdropFilter: 'none',
                    },
                },
            },
        },
    },
};

const lightPalette: ThemeOptions['palette'] = {
    mode: 'light',
    primary: {
        main: '#18191c',
        light: '#4a4945',
        dark: '#0e0f11',
        contrastText: '#f4f3f0',
    },
    secondary: {
        main: '#6b6963',
        light: '#86847d',
        dark: '#4a4945',
    },
    success: { main: '#2f9e63' },
    error: { main: '#d1442f' },
    warning: { main: '#b9862a' },
    info: { main: '#6b6963' },
    background: {
        default: '#f4f3f0',
        paper: '#ffffff',
    },
    text: {
        primary: '#18191c',
        secondary: 'rgba(24, 25, 28, 0.62)',
    },
    divider: '#dedcd6',
};

const darkPalette: ThemeOptions['palette'] = {
    mode: 'dark',
    primary: {
        main: '#ecebe7',
        light: '#ffffff',
        dark: '#c8c6bf',
        contrastText: '#0e0f11',
    },
    secondary: {
        main: '#a6a49d',
        light: '#c8c6bf',
        dark: '#86847d',
    },
    success: { main: '#3dbe7a' },
    error: { main: '#e5533d' },
    warning: { main: '#d9a441' },
    info: { main: '#a6a49d' },
    background: {
        default: '#0e0f11',
        paper: '#18191c',
    },
    text: {
        primary: '#ecebe7',
        secondary: 'rgba(236, 235, 231, 0.6)',
    },
    divider: '#24252a',
};

export const buildTheme = (mode: Mode, direction: Direction = 'ltr') =>
    createTheme({
        ...baseTheme,
        direction,
        palette: mode === 'light' ? lightPalette : darkPalette,
    });

export const lightTheme = buildTheme('light');
export const darkTheme = buildTheme('dark');
