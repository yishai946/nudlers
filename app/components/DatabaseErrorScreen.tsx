
import React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import StorageIcon from '@mui/icons-material/Storage';
import RefreshIcon from '@mui/icons-material/Refresh';
import { styled } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';

const Container = styled(Box)({
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    height: '100vh',
    background: 'linear-gradient(135deg, #0e0f11 0%, #18191c 50%, #2c2d32 100%)',
    color: '#fff',
    padding: '2rem',
    textAlign: 'center',
});

const IconWrapper = styled(Box)({
    marginBottom: '2rem',
    padding: '2rem',
    borderRadius: '50%',
    backgroundColor: 'rgba(229, 83, 61, 0.1)',
    animation: 'pulse 2s infinite',
    '@keyframes pulse': {
        '0%': { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(229, 83, 61, 0.4)' },
        '70%': { transform: 'scale(1.05)', boxShadow: '0 0 0 20px rgba(229, 83, 61, 0)' },
        '100%': { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(229, 83, 61, 0)' },
    },
});

const StyledButton = styled(Button)({
    marginTop: '2rem',
    padding: '12px 32px',
    borderRadius: '12px',
    background: 'linear-gradient(135deg, #c8c6bf 0%, #a6a49d 100%)',
    color: '#fff',
    textTransform: 'none',
    fontSize: '1rem',
    fontWeight: 600,
    '&:hover': {
        background: 'linear-gradient(135deg, #a6a49d 0%, #86847d 100%)',
        boxShadow: '0 8px 24px rgba(166, 164, 157, 0.3)',
    },
});

interface DatabaseErrorScreenProps {
    onRetry: () => void;
    isRetrying?: boolean;
}

const DatabaseErrorScreen: React.FC<DatabaseErrorScreenProps> = ({ onRetry, isRetrying }) => {
    const { t } = useTranslation(['misc', 'common']);
    return (
        <Container>
            <IconWrapper>
                <StorageIcon sx={{ fontSize: '64px', color: 'var(--n-error)' }} />
            </IconWrapper>
            <Typography variant="h3" sx={{ fontWeight: 700, mb: 2, background: 'linear-gradient(to right, #e5533d, #ec7a68)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                {t('misc:databaseError.title')}
            </Typography>
            <Typography variant="h6" sx={{ color: '#a6a49d', maxWidth: '600px', mb: 4, fontWeight: 400, lineHeight: 1.6 }}>
                {t('misc:databaseError.description')}
            </Typography>
            <StyledButton
                onClick={onRetry}
                disabled={isRetrying}
                startIcon={<RefreshIcon className={isRetrying ? 'spin' : ''} />}
                sx={{
                    '& .spin': { animation: 'spin 1s linear infinite' },
                    '@keyframes spin': { '100%': { transform: 'rotate(360deg)' } }
                }}
            >
                {isRetrying ? t('misc:databaseError.retrying') : t('misc:databaseError.retryButton')}
            </StyledButton>
        </Container>
    );
};

export default DatabaseErrorScreen;
