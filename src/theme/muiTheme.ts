import { createTheme, ThemeOptions } from '@mui/material/styles';

// Black & White palette - pure grayscale
const palette = {
  black: {
    main: '#050505',
    light: '#0f0f0f',
    dark: '#000000',
  },
  white: {
    main: '#f5f5f5',
    light: '#ffffff',
    dark: '#e5e5e5',
  },
  gray: {
    50: '#fafafa',
    100: '#f0f0f0',
    200: '#e5e5e5',
    300: '#d4d4d4',
    400: '#a3a3a3',
    500: '#737373',
    600: '#525252',
    700: '#404040',
    800: '#1a1a1a',
    900: '#0f0f0f',
    950: '#050505',
  },
};

const DISPLAY = '"Fraunces Variable", Fraunces, Georgia, serif';

const baseTheme: ThemeOptions = {
  typography: {
    fontFamily: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    h1: {
      fontFamily: DISPLAY,
      fontSize: '2.25rem',
      fontWeight: 300,
      letterSpacing: '-0.025em',
      lineHeight: 1.04,
    },
    h2: {
      fontFamily: DISPLAY,
      fontSize: '1.75rem',
      fontWeight: 300,
      letterSpacing: '-0.02em',
      lineHeight: 1.1,
    },
    h3: {
      fontFamily: DISPLAY,
      fontSize: '1.375rem',
      fontWeight: 300,
      letterSpacing: '-0.015em',
      lineHeight: 1.18,
    },
    h4: {
      fontSize: '1.125rem',
      fontWeight: 500,
      letterSpacing: '-0.01em',
      lineHeight: 1.3,
    },
    h5: {
      fontSize: '1rem',
      fontWeight: 500,
      lineHeight: 1.35,
    },
    h6: {
      fontSize: '0.875rem',
      fontWeight: 500,
      lineHeight: 1.4,
    },
    body1: {
      fontSize: '1rem',
      lineHeight: 1.5,
    },
    body2: {
      fontSize: '0.875rem',
      lineHeight: 1.45,
    },
    caption: {
      fontSize: '0.75rem',
      textTransform: 'none' as const,
      letterSpacing: '0.01em',
      fontWeight: 500,
      lineHeight: 1.35,
    },
    overline: {
      fontSize: '0.75rem',
      textTransform: 'none' as const,
      lineHeight: 1.2,
      fontWeight: 700,
      letterSpacing: '0.08em',
    },
  },
  shape: {
    borderRadius: 3,
  },
  components: {
    MuiButton: {
      defaultProps: {
        disableElevation: true,
      },
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          fontSize: '0.875rem',
          lineHeight: 1.25,
          borderRadius: 3,
          minHeight: 44,
          padding: '10px 16px',
          boxShadow: 'none',
          transition: 'background-color 120ms cubic-bezier(0.2, 0, 0, 1), border-color 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1), transform 120ms cubic-bezier(0.2, 0, 0, 1)',
          '&:hover': {
            boxShadow: 'none',
          },
          '&:active': { transform: 'scale(0.98)' },
          '&.Mui-disabled': { transform: 'none' },
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 4,
          boxShadow: 'none',
          backgroundImage: 'none',
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          borderRadius: 4,
          backgroundImage: 'none',
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          width: 44,
          height: 44,
          transition: 'background-color 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1), transform 120ms cubic-bezier(0.2, 0, 0, 1)',
          '&:active': { transform: 'scale(0.96)' },
        },
      },
    },
    MuiInputBase: {
      styleOverrides: {
        root: { minHeight: 44 },
        input: { fontVariantNumeric: 'tabular-nums' },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 500,
          borderRadius: 3,
          minHeight: 44,
          fontSize: '0.875rem',
        },
      },
    },
    MuiTabs: {
      styleOverrides: {
        indicator: {
          display: 'none',
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 500,
          borderRadius: 3,
          minHeight: 32,
        },
      },
    },
    MuiLinearProgress: {
      styleOverrides: {
        root: {
          borderRadius: 1,
          height: 6,
        },
        bar: {
          borderRadius: 1,
        },
      },
    },
    MuiSwitch: {
      styleOverrides: {
        root: {
          padding: 8,
        },
        track: {
          borderRadius: 3,
        },
        thumb: {
          borderRadius: 2,
          boxShadow: 'none',
        },
      },
    },
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          transition: 'background-color 0.3s ease, color 0.3s ease',
        },
      },
    },
  },
};

export const lightTheme = createTheme({
  ...baseTheme,
  palette: {
    mode: 'light',
    primary: {
      main: 'hsl(0 0% 0%)',
      light: palette.black.light,
      dark: palette.black.dark,
      contrastText: '#ffffff',
    },
    secondary: {
      main: 'hsl(0 0% 36%)',
      light: palette.gray[200],
      dark: palette.gray[600],
    },
    error: {
      main: 'hsl(16 100% 44%)',
    },
    success: {
      main: 'hsl(125 100% 28%)',
      light: 'hsl(72 100% 88%)',
    },
    warning: {
      main: 'hsl(16 100% 44%)',
    },
    info: {
      main: 'hsl(210 22% 32%)',
    },
    background: {
      default: 'hsl(0 0% 100%)',
      paper: 'hsl(0 0% 97%)',
    },
    text: {
      primary: 'hsl(0 0% 0%)',
      secondary: 'hsl(0 0% 36%)',
    },
    divider: 'hsl(0 0% 82%)',
    action: {
      hover: 'rgba(0, 0, 0, 0.04)',
      selected: 'rgba(0, 0, 0, 0.08)',
      disabledOpacity: 0.5,
    },
  },
});

export const darkTheme = createTheme({
  ...baseTheme,
  palette: {
    mode: 'dark',
    primary: {
      main: 'hsl(0 0% 100%)',
      light: palette.white.light,
      dark: palette.white.dark,
    },
    secondary: {
      main: 'hsl(0 0% 68%)',
      light: palette.gray[400],
      dark: palette.gray[600],
    },
    error: {
      main: 'hsl(18 100% 52%)',
    },
    success: {
      main: 'hsl(72 100% 50%)',
      light: 'hsl(72 60% 10%)',
    },
    warning: {
      main: 'hsl(18 100% 52%)',
    },
    info: {
      main: 'hsl(210 20% 78%)',
    },
    background: {
      default: 'hsl(0 0% 0%)',
      paper: 'hsl(0 0% 4%)',
    },
    text: {
      primary: 'hsl(0 0% 100%)',
      secondary: 'hsl(0 0% 66%)',
    },
    divider: 'hsl(0 0% 17%)',
    action: {
      hover: 'rgba(255, 255, 255, 0.07)',
      selected: 'rgba(255, 255, 255, 0.12)',
      disabledOpacity: 0.5,
    },
  },
  components: {
    ...baseTheme.components,
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          backgroundColor: 'hsl(0 0% 0%)',
          transition: 'background-color 0.3s ease, color 0.3s ease',
        },
      },
    },
  },
});

export { palette };
