import * as React from "react";


import AppBar from "@mui/material/AppBar";
import Box from "@mui/material/Box";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";

import Container from "@mui/material/Container";

import IconButton from "@mui/material/IconButton";
import Drawer from "@mui/material/Drawer";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Divider from "@mui/material/Divider";
import useMediaQuery from "@mui/material/useMediaQuery";
import { useTheme, styled } from "@mui/material/styles";

import PersonIcon from '@mui/icons-material/Person';
import SettingsIcon from '@mui/icons-material/Settings';
import HistoryIcon from '@mui/icons-material/History';
import SummarizeIcon from '@mui/icons-material/Summarize';
import ViewListIcon from '@mui/icons-material/ViewList';
import DashboardIcon from '@mui/icons-material/Dashboard';
import CreditCardIcon from '@mui/icons-material/CreditCard';
import BackupIcon from '@mui/icons-material/Backup';
import TimelineIcon from '@mui/icons-material/Timeline';


import dynamic from 'next/dynamic';
import DatabaseIndicator from './DatabaseIndicator';
import packageJson from '../package.json';
import SyncStatusIndicator from './SyncStatusIndicator';
import RepeatIcon from '@mui/icons-material/Repeat';
import InsightsIcon from '@mui/icons-material/Insights';
import TuneIcon from '@mui/icons-material/Tune';
import LightModeIcon from '@mui/icons-material/LightMode';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import { useColorMode } from '../context/ThemeContext';
import Image from 'next/image';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import { useAI } from '../context/AIContext';
import VersionIndicator from './VersionIndicator';
import LockIcon from '@mui/icons-material/Lock';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import MenuRounded from '@mui/icons-material/MenuRounded';
import { useStatus } from '../context/StatusContext';
import { useTranslation } from 'react-i18next';

const CategoryManagementModal = dynamic(() => import('./CategoryDashboard/components/CategoryManagementModal'), { ssr: false });
const CardVendorsModal = dynamic(() => import('./CardVendorsModal'), { ssr: false });
const DatabaseBackupModal = dynamic(() => import('./DatabaseBackupModal'), { ssr: false });
const SettingsModal = dynamic(() => import('./SettingsModal'), { ssr: false });
const SyncStatusModal = dynamic(() => import('./SyncStatusModal'), { ssr: false });



interface ResponsiveAppBarProps {
  currentView?: ViewType;
  onViewChange?: (view: ViewType) => void;
}



const StyledAppBar = styled(AppBar)(({ }) => ({
  background: 'var(--n-glass-bg)',
  backdropFilter: 'blur(12px)',
  borderBottom: '1px solid var(--n-border)',
  boxShadow: 'none',
  color: 'var(--n-text-primary)',
}));

const Logo = styled(Typography)({
  fontWeight: 700,
  letterSpacing: "-0.01em",
  color: 'var(--n-text-primary)',
  textDecoration: "none",
  cursor: "pointer",
  fontSize: '1.15rem',
  display: 'flex',
  alignItems: 'center',
  gap: '10px',
});



import { useView, type ViewType } from "./Layout";
import { useMoney } from "./money/useMoney";
import Badge from "@mui/material/Badge";
import NotificationsNoneRounded from "@mui/icons-material/NotificationsNoneRounded";
import HomeRounded from "@mui/icons-material/HomeRounded";
import SwapVertRounded from "@mui/icons-material/SwapVertRounded";
import DonutLargeRounded from "@mui/icons-material/DonutLargeRounded";
import EventRepeatRounded from "@mui/icons-material/EventRepeatRounded";
import SavingsRounded from "@mui/icons-material/SavingsRounded";
import SyncRounded from "@mui/icons-material/SyncRounded";
import TrackChangesIcon from "@mui/icons-material/TrackChanges";



function ResponsiveAppBar({ currentView = 'flow', onViewChange }: ResponsiveAppBarProps) {
  const theme = useTheme();
  const { t } = useTranslation('nav');
  const { toggleColorMode, mode } = useColorMode();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [mobileDrawerOpen, setMobileDrawerOpen] = React.useState(false);
  const [desktopDrawerOpen, setDesktopDrawerOpen] = React.useState(true); // Persistent drawer for desktop
  const [isCategoryManagementOpen, setIsCategoryManagementOpen] = React.useState(false);
  const [isCardVendorsOpen, setIsCardVendorsOpen] = React.useState(false);
  const [isBackupOpen, setIsBackupOpen] = React.useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = React.useState(false);

  // Use global sync drawer state
  const { syncDrawerOpen, setSyncDrawerOpen, syncDrawerWidth, setSyncDrawerWidth } = useView();
  const { toggleAI, isOpen: isAIOpen } = useAI();
  const { isVaultLocked, setIsVaultModalOpen, lockVault } = useStatus();

  const handleDrawerToggle = () => {
    setMobileDrawerOpen(!mobileDrawerOpen);
  };

  const handleDesktopDrawerToggle = () => {
    setDesktopDrawerOpen(!desktopDrawerOpen);
  };

  const handleLogoClick = () => {
    if (isMobile) {
      handleDrawerToggle();
    } else {
      handleDesktopDrawerToggle();
    }
  };

  // Update body class based on drawer state for CSS styling
  React.useEffect(() => {
    if (!isMobile) {
      if (desktopDrawerOpen) {
        document.body.classList.add('drawer-open');
        document.body.classList.remove('drawer-closed');
      } else {
        document.body.classList.add('drawer-closed');
        document.body.classList.remove('drawer-open');
      }
    }
    return () => {
      document.body.classList.remove('drawer-open', 'drawer-closed');
    };
  }, [desktopDrawerOpen, isMobile]);

  // Handle global Escape key to close AI assistant or Sync drawer
  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (syncDrawerOpen) {
          setSyncDrawerOpen(false);
        }
        if (isAIOpen) {
          toggleAI();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [syncDrawerOpen, isAIOpen, setSyncDrawerOpen, toggleAI]);

  const { model: money } = useMoney();
  const alertCount = money?.alerts.length ?? 0;

  type Item = { label: string; icon: React.ReactNode; view?: ViewType; action?: () => void; color?: string };
  const mainMenuItems: Item[] = [
    { label: t('view.flow'), icon: <HomeRounded />, view: 'flow' },
    { label: t('view.cashflow'), icon: <SwapVertRounded />, view: 'cashflow' },
    { label: t('view.plan'), icon: <DonutLargeRounded />, view: 'plan' },
    { label: t('view.fixed'), icon: <EventRepeatRounded />, view: 'fixed' },
    { label: t('view.assets'), icon: <SavingsRounded />, view: 'assets' },
    { label: t('view.monitor'), icon: <NotificationsNoneRounded />, view: 'monitor' },
  ];
  const viewMenuItems: Item[] = [
    { label: t('view.transactions'), icon: <DashboardIcon />, view: 'dashboard' },
    { label: t('view.summary'), icon: <SummarizeIcon />, view: 'summary' },
    { label: t('view.breakdown'), icon: <ViewListIcon />, view: 'breakdown' },
    { label: t('view.insights'), icon: <InsightsIcon />, view: 'insights' },
    { label: t('view.recurring'), icon: <RepeatIcon />, view: 'recurring' },
    { label: t('view.projection'), icon: <TimelineIcon />, view: 'projection' },
    { label: t('view.budgetManage'), icon: <TrackChangesIcon />, view: 'budget' },
    { label: t('view.audit'), icon: <HistoryIcon />, view: 'audit' },
  ];
  const settingsMenuItems: Item[] = [
    { label: t('view.accounts'), icon: <PersonIcon />, view: 'accounts' },
    { label: t('menu.cards'), icon: <CreditCardIcon />, action: () => setIsCardVendorsOpen(true) },
    { label: t('menu.sync'), icon: <SyncRounded />, action: () => setSyncDrawerOpen(true) },
    { label: t('menu.categories'), icon: <SettingsIcon />, action: () => setIsCategoryManagementOpen(true) },
    { label: t('menu.backup'), icon: <BackupIcon />, action: () => setIsBackupOpen(true) },
    { label: t('menu.settings'), icon: <TuneIcon />, action: () => setIsSettingsOpen(true) },
  ];
  const sections: Array<{ title: string; items: Item[] }> = [
    { title: t('section.main'), items: mainMenuItems },
    { title: t('section.views'), items: viewMenuItems },
    { title: t('section.settings'), items: settingsMenuItems },
  ];

  // Shared drawer content component
  const drawerContent = (isMobile: boolean) => (
    <Box
      sx={{
        width: isMobile ? 250 : 220,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        pb: isMobile ? 8 : 2,
        overflow: 'hidden', // Completely hide scrolling
      }}
      role="presentation"
    >
      {/* Content */}
      <Box sx={{
        flex: 1,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        // Hide scrollbar
        '&::-webkit-scrollbar': { display: 'none' },
        scrollbarWidth: 'none',  /* Firefox */
        msOverflowStyle: 'none',  /* IE and Edge */
      }}>
        {sections.map((sec, si) => (
          <Box key={sec.title} sx={{ p: 1, pb: 0 }}>
            {si > 0 && <Divider sx={{ my: 0.5 }} />}
            <Typography sx={{ px: 2, py: 0.75, fontSize: '12px', color: 'text.secondary', fontWeight: 500 }}>
              {sec.title}
            </Typography>
            <List disablePadding>
              {sec.items.map((item) => {
                const active = !!item.view && currentView === item.view;
                return (
                  <ListItem key={item.label} disablePadding>
                    <ListItemButton
                      onClick={() => {
                        if (item.view) onViewChange?.(item.view);
                        else item.action?.();
                        if (isMobile) handleDrawerToggle();
                      }}
                      sx={{
                        borderRadius: '10px',
                        mx: 1,
                        mb: 0.25,
                        py: 0.6,
                        minHeight: 36,
                        backgroundColor: active ? 'var(--n-bg-surface-alt)' : 'transparent',
                        '&:hover': { backgroundColor: theme.palette.action.hover },
                      }}
                    >
                      <ListItemIcon sx={{ color: active ? 'text.primary' : 'text.secondary', minWidth: 32, '& .MuiSvgIcon-root': { fontSize: 19 } }}>
                        {item.view === 'monitor' ? <Badge badgeContent={alertCount} color="warning" max={9}>{item.icon}</Badge> : item.icon}
                      </ListItemIcon>
                      <ListItemText
                        primary={item.label}
                        sx={{
                          m: 0,
                          '& .MuiTypography-root': {
                            fontSize: '0.875rem',
                            fontWeight: active ? 700 : 500,
                            color: active ? theme.palette.text.primary : theme.palette.text.secondary,
                          },
                        }}
                      />
                    </ListItemButton>
                  </ListItem>
                );
              })}
            </List>
          </Box>
        ))}
        {isMobile && (
          <Box sx={{ mt: 'auto', p: 2, pt: 1.5, display: 'flex', flexDirection: 'column', gap: 1, borderTop: 1, borderColor: 'divider' }}>
            <ListItemButton
              onClick={toggleColorMode}
              sx={{ borderRadius: '10px', py: 0.6, minHeight: 44 }}
            >
              <ListItemIcon sx={{ color: 'text.secondary', minWidth: 32, '& .MuiSvgIcon-root': { fontSize: 19 } }}>
                {mode === 'dark' ? <LightModeIcon /> : <DarkModeIcon />}
              </ListItemIcon>
              <ListItemText
                primary={mode === 'dark' ? t('tooltip.lightMode') : t('tooltip.darkMode')}
                sx={{ m: 0, '& .MuiTypography-root': { fontSize: '0.875rem', fontWeight: 500, color: theme.palette.text.secondary } }}
              />
            </ListItemButton>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1, flexWrap: 'wrap' }}>
              <Typography component="span" sx={{ fontSize: '12px', color: 'text.secondary' }}>v{packageJson.version}</Typography>
              <VersionIndicator />
              <DatabaseIndicator />
            </Box>
          </Box>
        )}
      </Box>

    </Box>
  );

  // Mobile drawer content
  const mobileDrawer = drawerContent(true);

  return (
    <>
      <StyledAppBar position="fixed">
        <Container maxWidth={false} sx={{ px: { xs: 1, sm: 2 } }}>
          <Toolbar disableGutters variant="dense" sx={{ minHeight: { xs: '56px', md: '48px' } }}>
            {/* Phones: the side menu (accounts, settings, sync, older views) opens from here */}
            <IconButton
              onClick={handleDrawerToggle}
              aria-label={t('tooltip.openMenu')}
              aria-expanded={mobileDrawerOpen}
              sx={{ display: { xs: 'inline-flex', md: 'none' }, flexShrink: 0, color: 'text.primary', width: 44, height: 44 }}
            >
              <MenuRounded />
            </IconButton>

            {/* Logo - always visible */}
            <Logo
              variant="h4"
              noWrap
              onClick={handleLogoClick}
              sx={{
                mr: { xs: 1, md: 2 },
                display: 'flex',
                flexShrink: 0,
                gap: { xs: '6px', md: '10px' },
                fontSize: { xs: '1.1rem', md: '1.5rem' },
              }}
            >
              <Image
                src="/shekel-logo.svg"
                alt="שקל"
                width={32}
                height={32}
                style={{
                  width: 'auto',
                  height: '28px',
                  objectFit: 'contain'
                }}
              />
              שקל
            </Logo>

            <Box sx={{ flexGrow: 1 }} />

            {/* Desktop Actions - Only status indicators */}
            <Box sx={{ flexGrow: 0, display: { xs: 'none', md: 'flex' }, alignItems: 'center', gap: '8px' }}>
              <IconButton onClick={() => onViewChange?.('monitor')} sx={{ color: 'text.primary' }} title={t('view.monitor')}>
                <Badge badgeContent={alertCount} color="warning" max={9}><NotificationsNoneRounded /></Badge>
              </IconButton>
              <IconButton
                onClick={toggleAI}
                sx={{
                  color: 'text.primary',
                  background: isAIOpen ? 'var(--n-bg-surface-alt)' : 'transparent',
                  transition: 'all 0.2s',
                  '&:hover': {
                    background: 'rgba(134, 132, 125, 0.2)',
                    transform: 'scale(1.1)'
                  }
                }}
                title={t('tooltip.aiAssistant')}
              >
                <AutoAwesomeIcon />
              </IconButton>
              <VersionIndicator />
              <SyncStatusIndicator onClick={() => setSyncDrawerOpen(true)} />
              <IconButton
                onClick={() => { if (isVaultLocked) { setIsVaultModalOpen(true); } else { lockVault(); } }}
                sx={{
                  color: isVaultLocked ? '#ec7a68' : '#3dbe7a',
                  background: isVaultLocked ? 'rgba(236, 122, 104, 0.05)' : 'rgba(61, 190, 122, 0.05)',
                  '&:hover': {
                    background: isVaultLocked ? 'rgba(236, 122, 104, 0.1)' : 'rgba(61, 190, 122, 0.1)',
                  }
                }}
                title={isVaultLocked ? t('tooltip.vaultLockedClickToUnlock') : t('tooltip.vaultUnlockedClickToLock')}
              >
                {isVaultLocked ? <LockIcon /> : <LockOpenIcon />}
              </IconButton>
              <IconButton onClick={toggleColorMode} sx={{ color: 'text.primary' }}>
                {mode === 'dark' ? <LightModeIcon /> : <DarkModeIcon />}
              </IconButton>
              <DatabaseIndicator />
            </Box>

            {/* Mobile Status Indicators: theme, version and DB status live in the side menu on phones */}
            <Box sx={{ flexGrow: 1, minWidth: 0, display: { xs: 'flex', md: 'none' }, justifyContent: 'flex-end', alignItems: 'center', gap: 0.5 }}>
              <IconButton onClick={() => onViewChange?.('monitor')} sx={{ color: 'text.primary', width: 44, height: 44 }} aria-label={t('view.monitor')}>
                <Badge badgeContent={alertCount} color="warning" max={9}><NotificationsNoneRounded /></Badge>
              </IconButton>
              <IconButton onClick={toggleAI} sx={{ color: isAIOpen ? '#86847d' : 'text.primary', width: 44, height: 44 }} aria-label={t('tooltip.aiAssistant')}>
                <AutoAwesomeIcon />
              </IconButton>
              <SyncStatusIndicator onClick={() => setSyncDrawerOpen(true)} />
              <IconButton
                onClick={() => { if (isVaultLocked) { setIsVaultModalOpen(true); } else { lockVault(); } }}
                sx={{ color: isVaultLocked ? '#ec7a68' : '#3dbe7a', width: 44, height: 44 }}
                aria-label={isVaultLocked ? t('tooltip.vaultLockedClickToUnlock') : t('tooltip.vaultUnlockedClickToLock')}
              >
                {isVaultLocked ? <LockIcon /> : <LockOpenIcon />}
              </IconButton>
            </Box>
          </Toolbar>
        </Container>
      </StyledAppBar>

      {/* Mobile Drawer */}
      <Drawer
        anchor="left"
        open={mobileDrawerOpen}
        onClose={handleDrawerToggle}
        ModalProps={{
          keepMounted: true, // Better open performance on mobile
        }}
        sx={{
          display: { xs: 'block', md: 'none' },
          '& .MuiDrawer-paper': {
            boxSizing: 'border-box',
            width: 250,
            background: 'var(--n-bg-main)',
            backdropFilter: 'blur(12px)',
          },
        }}
      >
        {mobileDrawer}
      </Drawer>

      {/* Desktop Persistent Drawer */}
      <Drawer
        variant="persistent"
        anchor="left"
        open={desktopDrawerOpen}
        sx={{
          display: { xs: 'none', md: 'block' },
          '& .MuiDrawer-paper': {
            boxSizing: 'border-box',
            width: 220,
            background: 'var(--n-bg-main)',
            backdropFilter: 'blur(10px)',
            borderRight: 'none',
            borderLeft: '1px solid var(--n-border)',
            top: '48px', // Height of AppBar
            height: 'calc(100vh - 48px)',
          },
        }}
      >
        {drawerContent(false)}
      </Drawer>
      <CategoryManagementModal
        open={isCategoryManagementOpen}
        onClose={() => setIsCategoryManagementOpen(false)}
        onCategoriesUpdated={() => {
          // Dispatch a custom event to trigger data refresh
          window.dispatchEvent(new CustomEvent('dataRefresh'));
        }}
      />
      <CardVendorsModal
        open={isCardVendorsOpen}
        onClose={() => setIsCardVendorsOpen(false)}
      />
      <DatabaseBackupModal
        open={isBackupOpen}
        onClose={() => setIsBackupOpen(false)}
      />
      <SettingsModal
        open={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />
      <SyncStatusModal
        open={syncDrawerOpen}
        onClose={() => setSyncDrawerOpen(false)}
        width={syncDrawerWidth}
        onWidthChange={setSyncDrawerWidth}
        onSyncSuccess={() => {
          window.dispatchEvent(new CustomEvent('dataRefresh'));
        }}
      />
    </>
  );
}

export default ResponsiveAppBar;
