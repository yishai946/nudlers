import { Theme } from '@mui/material/styles';

// Common table header cell styles
export const getTableHeaderCellStyle = (theme: Theme) => ({
  color: theme.palette.text.secondary,
  borderBottom: `2px solid ${theme.palette.divider}`,
  fontWeight: 700,
  fontSize: '0.75rem',
  textTransform: 'uppercase' as const,
  letterSpacing: '0.05em',
  background: theme.palette.mode === 'dark' ? 'rgba(24, 25, 28, 0.4)' : 'linear-gradient(135deg, #f4f3f0 0%, #eceae5 100%)',
  padding: '16px'
});

// Common table body cell styles
export const getTableBodyCellStyle = (theme: Theme) => ({
  color: theme.palette.text.primary,
  borderBottom: `1px solid ${theme.palette.divider}`,
  fontWeight: 500,
  fontSize: '0.875rem',
  padding: '16px'
});

// Common table row hover styles
export const TABLE_ROW_HOVER_STYLE = {
  cursor: 'pointer' as const,
  transition: 'all 0.2s ease-in-out'
};

export const getTableRowHoverBackground = (theme: Theme) =>
  theme.palette.mode === 'dark'
    ? 'rgba(166, 164, 157, 0.15)'
    : 'linear-gradient(135deg, rgba(200, 198, 191, 0.05) 0%, rgba(167, 139, 250, 0.05) 100%)';

