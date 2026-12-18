import React from "react";
import HomeRounded from "@mui/icons-material/HomeRounded";
import SwapVertRounded from "@mui/icons-material/SwapVertRounded";
import DonutLargeRounded from "@mui/icons-material/DonutLargeRounded";
import EventRepeatRounded from "@mui/icons-material/EventRepeatRounded";
import SavingsRounded from "@mui/icons-material/SavingsRounded";
import { useTranslation } from "react-i18next";
import s from "./money.module.css";

// Bottom tab bar on phones: the five money screens. Everything else stays in the menu.
export const TAB_VIEWS = ["flow", "cashflow", "plan", "fixed", "assets"] as const;
export type TabView = (typeof TAB_VIEWS)[number];

const ICONS: Record<TabView, React.ReactNode> = {
    flow: <HomeRounded />, cashflow: <SwapVertRounded />, plan: <DonutLargeRounded />, fixed: <EventRepeatRounded />, assets: <SavingsRounded />,
};

const MobileTabs: React.FC<{ current: string; onChange: (v: TabView) => void }> = ({ current, onChange }) => {
    const { t } = useTranslation("nav");
    return (
        <nav className={s.tabs} aria-label={t("section.main")}>
            {TAB_VIEWS.map((v) => (
                <button key={v} type="button" aria-current={current === v ? "page" : undefined} onClick={() => { onChange(v); window.scrollTo({ top: 0 }); }}>
                    {ICONS[v]}
                    {t(`view.${v}`)}
                </button>
            ))}
        </nav>
    );
};

export default MobileTabs;
