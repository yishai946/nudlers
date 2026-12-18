/* eslint-disable @typescript-eslint/no-explicit-any -- MCP tool handlers consume dynamic JSON responses from internal APIs whose shapes vary by endpoint; row-level typing would duplicate ad-hoc shapes from many endpoints */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { BANK_VENDORS } from "./constants";
import { isCardBill } from "./money";

// Configuration
// In Next.js, we can trust the internal port or use localhost
const PORT = process.env.PORT || "3000";
const API_BASE = process.env.NUDLERS_API_URL || `http://localhost:${PORT}/api`;

const MAX_LIST_ITEMS = 20;
const NON_SPEND_CATEGORIES = ["Bank", "Income"];

// Helper function to make API requests
async function apiRequest<T>(
    endpoint: string,
    options: RequestInit = {}
): Promise<T> {
    const url = `${API_BASE}${endpoint}`;

    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...options.headers,
        },
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`API request failed: ${response.status} - ${errorText}`);
    }

    return response.json() as Promise<T>;
}

// Card-bill debits and own-account transfers are not spending: the card's own
// purchases are already counted. Rows from /transactions carry flow_type.
const NON_SPEND_FLOWS = ["card_settlement", "internal_transfer"];
function spendRows<T extends { flow_type?: string }>(rows: T[]): T[] {
    return rows.filter((r) => !NON_SPEND_FLOWS.includes(r?.flow_type ?? ""));
}

// Label a transaction line: income, and a note for rows that are not spending.
function flowNote(t: any): string {
    if (t?.flow_type === "card_settlement") return " [card bill, purchases counted on the card]";
    if (t?.flow_type === "internal_transfer") return " [transfer between own accounts]";
    if (Number(t?.price) > 0) return " [income/refund]";
    return "";
}

// Sum only charges (negative amounts, app-wide convention) as positive spend;
// refunds/income are excluded so they don't inflate "Total Spending" figures.
function totalSpend(amounts: Array<number | string | null | undefined>): number {
    return amounts.reduce((sum: number, raw) => {
        const p = Number(raw) || 0;
        return p < 0 ? sum - p : sum;
    }, 0);
}

// Signed price for a manual transaction: charges are stored negative,
// income positive (app-wide convention). Exported for tests.
export function signedManualPrice(price: number, type: "expense" | "income"): number {
    return type === "income" ? Math.abs(price) : -Math.abs(price);
}

// Helper to format currency
function formatCurrency(amount: number): string {
    return new Intl.NumberFormat("he-IL", {
        style: "currency",
        currency: "ILS",
    }).format(amount);
}

export function createMcpServer() {
    const server = new McpServer({
        name: "nudlers",
        version: "1.0.0",
    });

    // ============================================================================
    // TOOL: Get Monthly Summary
    // ============================================================================
    server.registerTool(
        "get_monthly_summary",
        {
            description: "Get a monthly financial summary with expenses grouped by vendor/card. Returns bank income, bank expenses, card expenses, and net balance.",
            inputSchema: {
                billingCycle: z
                    .string()
                    .optional()
                    .describe("Billing cycle in YYYY-MM format (e.g., 2026-01). If not provided, uses current month."),
                startDate: z
                    .string()
                    .optional()
                    .describe("Start date in YYYY-MM-DD format (alternative to billingCycle)"),
                endDate: z
                    .string()
                    .optional()
                    .describe("End date in YYYY-MM-DD format (alternative to billingCycle)"),
                groupBy: z
                    .enum(["vendor", "description", "last4digits"])
                    .optional()
                    .describe("How to group results: 'vendor' (default), 'description', or 'last4digits'"),
            },
        },
        async ({ billingCycle, startDate, endDate, groupBy }) => {
            try {
                const params = new URLSearchParams();

                if (billingCycle) {
                    params.append("billingCycle", billingCycle);
                } else if (startDate && endDate) {
                    params.append("startDate", startDate);
                    params.append("endDate", endDate);
                } else {
                    // Default to current month
                    const now = new Date();
                    const currentCycle = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
                    params.append("billingCycle", currentCycle);
                }

                if (groupBy) {
                    params.append("groupBy", groupBy);
                }
                if (groupBy === "description") {
                    params.append("excludeBankTransactions", "true");
                }
                params.append("limit", "1000");

                const response = await apiRequest<{ items: any[] } | any[]>(`/reports/monthly-summary?${params}`);
                let data: any[] = [];

                if (Array.isArray(response)) {
                    data = response;
                } else if (response && Array.isArray(response.items)) {
                    data = response.items;
                }
                const partial = !Array.isArray(response) && Number((response as any)?.total) > data.length;
                if (groupBy === "description") {
                    data = data.filter((row: any) => !NON_SPEND_CATEGORIES.includes(row.category));
                }

                if (!data || data.length === 0) {
                    return {
                        content: [{ type: "text", text: "No data found for the specified period." }],
                    };
                }

                // Calculate totals
                let totalCardExpenses = 0;
                let totalBankIncome = 0;
                let totalBankExpenses = 0;
                let totalCardSettlements = 0;
                let totalInternalTransfers = 0;

                const lines = data.map((row: any) => {
                    const cardExpenses = groupBy === "description" ? -Number(row.amount) : Number(row.card_expenses);
                    totalCardExpenses += cardExpenses || 0;
                    totalBankIncome += Number(row.bank_income) || 0;
                    totalBankExpenses += Number(row.bank_expenses) || 0;
                    totalCardSettlements += Number(row.card_settlements) || 0;
                    totalInternalTransfers += Number(row.internal_transfers) || 0;

                    if (groupBy === "description") {
                        return `• ${row.description} (${row.category || "Uncategorized"}): ${formatCurrency(cardExpenses)} (${row.transaction_count} transactions)`;
                    } else if (groupBy === "last4digits") {
                        return `• Card ***${row.last4digits}: ${formatCurrency(row.card_expenses)} (${row.transaction_count} transactions)`;
                    } else {
                        const name = row.vendor_nickname || row.vendor;
                        return `• ${name}: Card ${formatCurrency(row.card_expenses)}, Bank Income ${formatCurrency(row.bank_income)}, Bank Expenses ${formatCurrency(row.bank_expenses)}`;
                    }
                });

                const summary = [
                    `📊 Monthly Summary`,
                    `Period: ${params.get("billingCycle") || `${startDate} to ${endDate}`}`,
                    "",
                    "--- Breakdown ---",
                    ...lines,
                    "",
                    "--- Totals ---",
                    ...(partial ? [`⚠️ Partial: only the top ${data.length} of ${(response as any).total} rows are included`] : []),
                    `💳 Total Card Expenses: ${formatCurrency(totalCardExpenses)}`,
                    ...(groupBy === "description" ? [] : [
                        `📈 Total Bank Income: ${formatCurrency(totalBankIncome)}`,
                        `📉 Total Bank Expenses: ${formatCurrency(totalBankExpenses)}`,
                        `💰 Net Balance: ${formatCurrency(totalBankIncome - totalBankExpenses - totalCardExpenses)}`,
                        "",
                        "--- Not counted as income or spending ---",
                        `🔁 Card bills paid from the bank: ${formatCurrency(totalCardSettlements)} (their purchases are in Card Expenses)`,
                        `↔️ Transfers between own accounts (net): ${formatCurrency(totalInternalTransfers)}`,
                    ]),
                ].join("\n");

                return {
                    content: [{ type: "text", text: summary }],
                };
            } catch (error) {
                return {
                    content: [{ type: "text", text: `Error fetching monthly summary: ${error}` }],
                };
            }
        }
    );

    // ============================================================================
    // TOOL: Get Category Expenses
    // ============================================================================
    server.registerTool(
        "get_category_expenses",
        {
            description: "Get all transactions for a specific category in a given time period.",
            inputSchema: {
                category: z.string().describe("Category name to filter by (e.g., 'Groceries', 'Dining')"),
                billingCycle: z
                    .string()
                    .optional()
                    .describe("Billing cycle in YYYY-MM format"),
                startDate: z.string().optional().describe("Start date in YYYY-MM-DD format"),
                endDate: z.string().optional().describe("End date in YYYY-MM-DD format"),
                limit: z.number().optional().describe("Maximum number of transactions to return (default 50)"),
            },
        },
        async ({ category, billingCycle, startDate, endDate, limit = 50 }) => {
            try {
                const params = new URLSearchParams();
                params.append("category", category);

                if (billingCycle) {
                    params.append("billingCycle", billingCycle);
                } else if (startDate && endDate) {
                    params.append("startDate", startDate);
                    params.append("endDate", endDate);
                } else {
                    const now = new Date();
                    params.append("billingCycle", `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
                }

                if (limit) {
                    params.append("limit", limit.toString());
                }

                const response = await apiRequest<{ items: any[] } | any[]>(`/transactions?${params}`);

                let data: any[] = [];
                if (Array.isArray(response)) {
                    data = response;
                } else if (response && Array.isArray(response.items)) {
                    data = response.items;
                }

                if (!data || data.length === 0) {
                    return {
                        content: [{ type: "text", text: `No transactions found for category "${category}".` }],
                    };
                }

                const total = totalSpend(spendRows(data).map((t) => t.price));

                const transactions = data.slice(0, 20).map((t: any) => {
                    const date = new Date(t.date).toLocaleDateString("he-IL");
                    const installment = t.installments_total > 1
                        ? ` (${t.installments_number}/${t.installments_total})`
                        : "";
                    return `• ${date}: ${t.name} - ${formatCurrency(Math.abs(t.price))}${installment}`;
                });

                const summary = [
                    `📁 Category: ${category}`,
                    `💰 Total Spent: ${formatCurrency(total)} (${data.length} transactions)`,
                    "",
                    "--- Recent Transactions ---",
                    ...transactions,
                    data.length >= limit ? `\n... and more transactions available (use limit param to see more)` : "",
                ].join("\n");

                return {
                    content: [{ type: "text", text: summary }],
                };
            } catch (error) {
                return {
                    content: [{ type: "text", text: `Error fetching category expenses: ${error}` }],
                };
            }
        }
    );

    // ============================================================================
    // TOOL: Get All Categories
    // ============================================================================
    server.registerTool(
        "get_all_categories",
        {
            description: "List all spending categories that exist in the system.",
        },
        async () => {
            try {
                const response = await apiRequest<string[] | { items: string[] }>("/categories");
                let data: string[] = [];
                if (Array.isArray(response)) {
                    data = response;
                } else if (response && Array.isArray((response as any).items)) {
                    data = (response as any).items;
                }

                if (!data || data.length === 0) {
                    return {
                        content: [{ type: "text", text: "No categories found." }],
                    };
                }

                const summary = [
                    `📋 All Categories (${data.length} total)`,
                    "",
                    ...data.map((cat: string) => `• ${cat}`),
                ].join("\n");

                return {
                    content: [{ type: "text", text: summary }],
                };
            } catch (error) {
                return {
                    content: [{ type: "text", text: `Error fetching categories: ${error}` }],
                };
            }
        }
    );

    // ============================================================================
    // TOOL: Search Transactions
    // ============================================================================
    server.registerTool(
        "search_transactions",
        {
            description: "Search for transactions by description, vendor, category, label, or identifier. Each line ends with the transaction id that update_transaction takes.",
            inputSchema: {
                query: z.string().min(2).describe("Search query (minimum 2 characters)"),
                billingCycle: z.string().optional().describe("Filter by billing cycle (YYYY-MM)"),
                startDate: z.string().optional().describe("Filter start date (YYYY-MM-DD)"),
                endDate: z.string().optional().describe("Filter end date (YYYY-MM-DD)"),
            },
        },
        async ({ query, billingCycle, startDate, endDate }) => {
            try {
                const params = new URLSearchParams();
                params.append("q", query);

                if (billingCycle) {
                    params.append("billingCycle", billingCycle);
                } else if (startDate && endDate) {
                    params.append("startDate", startDate);
                    params.append("endDate", endDate);
                }

                const response = await apiRequest<{ items: any[] } | any[]>(`/transactions?${params}`);

                let data: any[] = [];
                if (Array.isArray(response)) {
                    data = response;
                } else if (response && Array.isArray(response.items)) {
                    data = response.items;
                }

                if (!data || data.length === 0) {
                    return {
                        content: [{ type: "text", text: `No transactions found matching "${query}".` }],
                    };
                }

                const total = totalSpend(spendRows(data).map((t) => t.price));

                const transactions = data.slice(0, 25).map((t: any) => {
                    const date = new Date(t.date).toLocaleDateString("he-IL");
                    const category = t.category || "Uncategorized";
                    const vendor = t.vendor_nickname || t.vendor;
                    return `• ${date}: ${t.name} (${category}) - ${formatCurrency(Math.abs(t.price))} [${vendor}]${flowNote(t)}${t.notes ? ` label: ${t.notes}` : ""} id: ${t.identifier}|${t.vendor}`;
                });

                const summary = [
                    `🔍 Search Results for "${query}"`,
                    `Found ${data.length} transactions, Total Spent: ${formatCurrency(total)}`,
                    "",
                    ...transactions,
                    data.length > 25 ? `\n... and ${data.length - 25} more results` : "",
                ].join("\n");

                return {
                    content: [{ type: "text", text: summary }],
                };
            } catch (error) {
                return {
                    content: [{ type: "text", text: `Error searching transactions: ${error}` }],
                };
            }
        }
    );

    // ============================================================================
    // TOOL: Get Budgets
    // ============================================================================
    server.registerTool(
        "get_budgets",
        {
            description: "Get budget vs actual spending comparison for all categories.",
            inputSchema: {
                billingCycle: z
                    .string()
                    .optional()
                    .describe("Billing cycle in YYYY-MM format. Defaults to current month."),
            },
        },
        async ({ billingCycle }) => {
            try {
                const params = new URLSearchParams();

                if (billingCycle) {
                    params.append("billingCycle", billingCycle);
                } else {
                    const now = new Date();
                    params.append("billingCycle", `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
                }

                const data = await apiRequest<any>(`/reports/budget-vs-actual?${params}`);

                if (!data || !data.categories || data.categories.length === 0) {
                    return {
                        content: [{ type: "text", text: "No budget data found." }],
                    };
                }

                const budgeted = data.categories.filter((cat: any) => cat.has_budget);
                if (budgeted.length === 0) {
                    return {
                        content: [{ type: "text", text: "No budgets set." }],
                    };
                }
                const categories = budgeted.map((cat: any) => {
                    const budget = Number(cat.budget_limit) || 0;
                    const actual = Number(cat.actual_spent) || 0;
                    const remaining = budget - actual;
                    const percentage = budget > 0 ? Math.round((actual / budget) * 100) : 0;

                    let status = "✅";
                    if (percentage > 100) status = "🔴";
                    else if (percentage > 80) status = "🟡";

                    return `${status} ${cat.category}: ${formatCurrency(actual)} / ${formatCurrency(budget)} (${percentage}%) - ${remaining >= 0 ? "Remaining" : "Over"}: ${formatCurrency(Math.abs(remaining))}`;
                });

                const totalBudget = budgeted.reduce((sum: number, cat: any) => sum + (Number(cat.budget_limit) || 0), 0);
                const totalActual = budgeted.reduce((sum: number, cat: any) => sum + (Number(cat.actual_spent) || 0), 0);

                const summary = [
                    `💰 Budget vs Actual - ${billingCycle || "Current Month"}`,
                    "",
                    "--- By Category ---",
                    ...categories,
                    "",
                    "--- Total ---",
                    `Budget: ${formatCurrency(totalBudget)}`,
                    `Actual: ${formatCurrency(totalActual)}`,
                    `Remaining: ${formatCurrency(totalBudget - totalActual)}`,
                ].join("\n");

                return {
                    content: [{ type: "text", text: summary }],
                };
            } catch (error) {
                return {
                    content: [{ type: "text", text: `Error fetching budgets: ${error}` }],
                };
            }
        }
    );

    // ============================================================================
    // TOOL: Get Anomalies
    // ============================================================================
    // Read-only view of the anomaly inbox the nightly sync fills (price hikes,
    // new recurring charges, category spikes), so an assistant can raise them.
    server.registerTool(
        "get_anomalies",
        {
            description: "List detected spending anomalies (price hikes on recurring charges, new recurring charges, category spending spikes). Read-only. Defaults to open anomalies, highest severity first.",
            inputSchema: {
                status: z
                    .enum(["open", "acknowledged", "dismissed", "normal"])
                    .optional()
                    .describe("Which anomalies to list (default: open)"),
                limit: z.number().optional().describe("Maximum number to return (default 20)"),
            },
        },
        async ({ status = "open", limit = MAX_LIST_ITEMS }) => {
            try {
                const data = await apiRequest<{ anomalies?: any[]; total?: number }>(
                    `/anomalies?status=${encodeURIComponent(status)}`
                );
                const rows = Array.isArray(data?.anomalies) ? data.anomalies : [];
                if (rows.length === 0) {
                    return { content: [{ type: "text", text: `No ${status} anomalies.` }] };
                }
                const lines = rows.slice(0, limit).map((a: any) => {
                    const when = a.created_at ? new Date(a.created_at).toLocaleDateString("he-IL") : "";
                    const body = a.body ? ` — ${a.body}` : "";
                    return `• [${a.severity}] ${a.type}: ${a.title}${body} (${when}) id: ${a.id}`;
                });
                const text = [
                    `🚨 Anomalies (${status}): ${rows.length}`,
                    "",
                    ...lines,
                    rows.length > limit ? `\n... and ${rows.length - limit} more` : "",
                ].join("\n");
                return { content: [{ type: "text", text }] };
            } catch (error) {
                return { content: [{ type: "text", text: `Error fetching anomalies: ${error}` }] };
            }
        }
    );

    // ============================================================================
    // TOOL: Get Sync Status
    // ============================================================================
    server.registerTool(
        "get_sync_status",
        {
            description: "Get the synchronization status for all connected bank accounts and credit cards.",
        },
        async () => {
            try {
                const [data, events] = await Promise.all([
                    apiRequest<any>("/scrapers/status"),
                    apiRequest<any[]>("/scrape-events?limit=200"),
                ]);
                if (!Array.isArray(data?.accountSyncStatus) || !Array.isArray(events)) {
                    throw new Error("unexpected /scrapers/status response");
                }

                if (data.activeAccounts === 0) {
                    return {
                        content: [{ type: "text", text: "No accounts configured." }],
                    };
                }

                // scrape_events has no account id, so failures can't be pinned to one of several same-vendor accounts
                const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
                const failures = events.filter((e: any) => e.triggered_by !== "messaging_cron" &&
                    ["failed", "error"].includes(e.status) && new Date(e.created_at).getTime() > dayAgo);
                const accounts = data.accountSyncStatus.map((acc: any) => {
                    const lastSync = acc.last_synced_at
                        ? new Date(acc.last_synced_at).toLocaleString("he-IL")
                        : "Never";
                    return `• ${acc.nickname || acc.vendor}: Last sync ${lastSync}`;
                });

                const latest = data.latestScrape;
                const summary = [
                    `🔄 Sync Status (${data.syncHealth})`,
                    "",
                    ...accounts,
                    "",
                    ...(failures.length ? ["❌ Failed runs (last 24h):", ...failures.map((e: any) =>
                        `• ${e.vendor} at ${new Date(e.created_at).toLocaleString("he-IL")}${e.message ? `: ${e.message}` : ""}`), ""] : []),
                    ...(latest ? [`Last run: ${latest.vendor} — ${latest.status}${latest.message ? ` (${latest.message})` : ""}`] : []),
                    data.settings?.enabled
                        ? `⚙️ Auto-sync: Enabled (daily at ${data.settings.syncHour}:00)`
                        : "⚙️ Auto-sync: Disabled",
                ].join("\n");

                return {
                    content: [{ type: "text", text: summary }],
                };
            } catch (error) {
                return {
                    content: [{ type: "text", text: `Error fetching sync status: ${error}` }],
                };
            }
        }
    );

    // ============================================================================
    // TOOL: Get Recurring Payments
    // ============================================================================
    server.registerTool(
        "get_recurring_payments",
        {
            description: "Get a list of recurring payments and installments.",
        },
        async () => {
            try {
                const data = await apiRequest<any>("/reports/recurring-payments?limit=500");
                if (!Array.isArray(data?.installments) || !Array.isArray(data?.recurring)) {
                    throw new Error("unexpected /reports/recurring-payments response");
                }
                const installments = data.installments.filter((p: any) => p.status === "active");
                const recurring = data.recurring;

                if (installments.length === 0 && recurring.length === 0) {
                    return {
                        content: [{ type: "text", text: "No recurring payments found." }],
                    };
                }

                // next_payment_date is a local-midnight Date serialized to UTC; slicing the ISO string can land a day early
                const nextDate = (p: any) => p.next_payment_date ? ` — next ${new Date(p.next_payment_date).toLocaleDateString("en-CA")}` : "";
                const installmentCount = data.summary?.activeInstallmentsCount ?? installments.length;
                const recurringCount = data.pagination?.totalRecurring ?? recurring.length;
                const capped = (items: any[], total: number, line: (p: any) => string) => [
                    ...items.slice(0, MAX_LIST_ITEMS).map(line),
                    ...(total > MAX_LIST_ITEMS ? [`… and ${total - MAX_LIST_ITEMS} more`] : []),
                ];
                const summary = [
                    `🔄 Recurring Payments & Installments`,
                    "",
                    `📦 Active installments (${installmentCount}):`,
                    ...capped(installments, installmentCount, (p: any) =>
                        `• ${p.name}: ${formatCurrency(Math.abs(p.price))} (${p.current_installment}/${p.total_installments})${nextDate(p)}`),
                    "",
                    `🔁 Recurring (${recurringCount}):`,
                    ...capped(recurring, recurringCount, (p: any) =>
                        `• ${p.name}: ${formatCurrency(Math.abs(p.monthly_amount ?? p.price))} ${p.frequency || ""}${nextDate(p)}`),
                ].join("\n");

                return {
                    content: [{ type: "text", text: summary }],
                };
            } catch (error) {
                return {
                    content: [{ type: "text", text: `Error fetching recurring payments: ${error}` }],
                };
            }
        }
    );

    // ============================================================================
    // TOOL: List Accounts
    // ============================================================================
    server.registerTool(
        "list_accounts",
        {
            description: "List all configured bank accounts and credit cards.",
        },
        async () => {
            try {
                const data = await apiRequest<any[]>("/credentials");

                if (!data || data.length === 0) {
                    return {
                        content: [{ type: "text", text: "No accounts configured." }],
                    };
                }

                const accounts = data.map((acc: any) => {
                    const type = BANK_VENDORS.includes(acc.vendor) ? "🏦" : "💳";
                    const name = acc.nickname || acc.vendor;
                    return `${type} ${name} (${acc.vendor})`;
                });

                const summary = [
                    `📋 Configured Accounts (${data.length} total)`,
                    "",
                    ...accounts,
                ].join("\n");

                return {
                    content: [{ type: "text", text: summary }],
                };
            } catch (error) {
                return {
                    content: [{ type: "text", text: `Error fetching accounts: ${error}` }],
                };
            }
        }
    );

    // ============================================================================
    // TOOL: Get All Transactions
    // ============================================================================
    server.registerTool(
        "get_all_transactions",
        {
            description: "Get all transactions for a specific time period.",
            inputSchema: {
                billingCycle: z.string().optional().describe("Billing cycle in YYYY-MM format"),
                startDate: z.string().optional().describe("Start date in YYYY-MM-DD format"),
                endDate: z.string().optional().describe("End date in YYYY-MM-DD format"),
                limit: z.number().optional().describe("Maximum number of transactions to return (default 50)"),
            },
        },
        async ({ billingCycle, startDate, endDate, limit = 50 }) => {
            try {
                const params = new URLSearchParams();

                if (billingCycle) {
                    params.append("billingCycle", billingCycle);
                } else if (startDate && endDate) {
                    params.append("startDate", startDate);
                    params.append("endDate", endDate);
                } else {
                    const now = new Date();
                    params.append("billingCycle", `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
                }

                if (limit) {
                    params.append("limit", limit.toString());
                }

                const response = await apiRequest<{ items: any[] } | any[]>(`/transactions?${params}`);

                let data: any[] = [];
                if (Array.isArray(response)) {
                    data = response;
                } else if (response && Array.isArray(response.items)) {
                    data = response.items;
                }

                if (!data || data.length === 0) {
                    return {
                        content: [{ type: "text", text: "No transactions found for the specified period." }],
                    };
                }

                // Sort by date descending
                const sorted = data.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
                const total = totalSpend(spendRows(sorted).map((t) => t.price));

                const transactions = sorted.slice(0, limit).map((t: any) => {
                    const date = new Date(t.date).toLocaleDateString("he-IL");
                    const category = t.category || "Uncategorized";
                    return `• ${date}: ${t.name} (${category}) - ${formatCurrency(Math.abs(t.price))}${flowNote(t)}${t.notes ? ` label: ${t.notes}` : ""} id: ${t.identifier}|${t.vendor}`;
                });

                const summary = [
                    `📜 All Transactions`,
                    `Period: ${params.get("billingCycle") || `${startDate} to ${endDate}`}`,
                    `Total Spent: ${formatCurrency(total)} (${data.length} transactions)`,
                    "",
                    ...transactions,
                    data.length > limit ? `\n... and ${data.length - limit} more transactions` : "",
                ].join("\n");

                return {
                    content: [{ type: "text", text: summary }],
                };
            } catch (error) {
                return {
                    content: [{ type: "text", text: `Error fetching transactions: ${error}` }],
                };
            }
        }
    );

    // ============================================================================
    // TOOL: Add Manual Expense
    // ============================================================================
    server.registerTool(
        "add_manual_expense",
        {
            description: "Add a manual expense or income transaction. Use this for cash purchases, transfers, or transactions not captured by bank scrapers.",
            inputSchema: {
                name: z.string().min(1).describe("Transaction description (e.g., 'Coffee at local cafe', 'Grocery shopping')"),
                price: z.number().describe("Amount in ILS as a positive number. Direction is determined by 'type'."),
                type: z.enum(["expense", "income"]).optional().describe("Transaction type: 'expense' (default) or 'income'"),
                date: z.string().describe("Transaction date in YYYY-MM-DD format"),
                category: z.string().optional().describe("Category name (e.g., 'Dining', 'Groceries', 'Transportation')"),
                memo: z.string().optional().describe("Additional notes or details about the transaction"),
            },
        },
        async ({ name, price, type = "expense", date, category, memo }) => {
            try {
                // Validate date format
                const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
                if (!dateRegex.test(date)) {
                    return {
                        content: [{ type: "text", text: `Invalid date format. Please use YYYY-MM-DD (e.g., 2024-01-15).` }],
                    };
                }

                const response = await apiRequest<any>("/transactions", {
                    method: "POST",
                    body: JSON.stringify({
                        name,
                        // App-wide convention: charges negative, income positive.
                        price: signedManualPrice(price, type),
                        date,
                        category,
                        memo,
                        vendor: "manual",
                    }),
                });

                if (response.success) {
                    const txn = response.transaction;
                    const formattedDate = new Date(txn.date).toLocaleDateString("he-IL");
                    const formattedAmount = formatCurrency(Math.abs(txn.price));

                    const summary = [
                        `✅ Manual ${type} added successfully!`,
                        "",
                        `📝 Description: ${txn.name}`,
                        `💰 Amount: ${formattedAmount}`,
                        `📅 Date: ${formattedDate}`,
                        txn.category ? `📁 Category: ${txn.category}` : "",
                        txn.memo ? `📋 Memo: ${txn.memo}` : "",
                    ].filter(Boolean).join("\n");

                    return {
                        content: [{ type: "text", text: summary }],
                    };
                } else {
                    return {
                        content: [{ type: "text", text: `Failed to add transaction: ${response.error || "Unknown error"}` }],
                    };
                }
            } catch (error) {
                return {
                    content: [{ type: "text", text: `Error adding manual expense: ${error}` }],
                };
            }
        }
    );

    // ============================================================================
    // TOOL: Get Category Breakdown
    // ============================================================================
    server.registerTool(
        "get_category_breakdown",
        {
            description: "Get a breakdown of spending by category for a given period. Shows total spent per category with transaction counts.",
            inputSchema: {
                billingCycle: z.string().optional().describe("Billing cycle in YYYY-MM format"),
                startDate: z.string().optional().describe("Start date in YYYY-MM-DD format"),
                endDate: z.string().optional().describe("End date in YYYY-MM-DD format"),
            },
        },
        async ({ billingCycle, startDate, endDate }) => {
            try {
                const params = new URLSearchParams();

                if (billingCycle) {
                    params.append("billingCycle", billingCycle);
                } else if (startDate && endDate) {
                    params.append("startDate", startDate);
                    params.append("endDate", endDate);
                } else {
                    const now = new Date();
                    params.append("billingCycle", `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
                }

                // The refactored endpoint now returns the summary directly
                const responseData = await apiRequest<{ items: any[] }>(`/reports/monthly-summary?${params}&groupBy=category&limit=1000`);
                const response = responseData.items || [];
                const partial = Number((responseData as any).total) > response.length;

                if (!response || response.length === 0) {
                    return {
                        content: [{ type: "text", text: "No transactions found for the specified period." }],
                    };
                }

                // Sort by total DESC (highest absolute spending first)
                const sorted = response.filter((row: any) =>
                    Number(row.total) < 0 && !NON_SPEND_CATEGORIES.includes(row.category)).sort((a, b) => {
                    const totalA = Math.abs(Number(a.total) || 0);
                    const totalB = Math.abs(Number(b.total) || 0);
                    return totalB - totalA;
                });
                const grandTotal = totalSpend(sorted.map((v) => v.total));

                const lines = sorted.map((row) => {
                    const total = Math.abs(Number(row.total) || 0);
                    const percentage = grandTotal > 0 ? Math.round((total / grandTotal) * 100) : 0;
                    return `• ${row.category || "Uncategorized"}: ${formatCurrency(total)} (${row.count} txs, ${percentage}%)`;
                });

                const summary = [
                    `📊 Category Breakdown`,
                    `Period: ${params.get("billingCycle") || `${startDate} to ${endDate}`}`,
                    `Total Spending: ${formatCurrency(grandTotal)}`,
                    ...(partial ? [`⚠️ Partial: only the top ${response.length} of ${(responseData as any).total} categories are included`] : []),
                    "",
                    "--- By Category ---",
                    ...lines,
                ].join("\n");

                return {
                    content: [{ type: "text", text: summary }],
                };
            } catch (error) {
                return {
                    content: [{ type: "text", text: `Error fetching category breakdown: ${error}` }],
                };
            }
        }
    );

    // ============================================================================
    // TOOL: Get Balance Projection
    // ============================================================================
    server.registerTool(
        "get_balance_projection",
        {
            description: "Get a daily balance projection for the next 30 days. Accounts for bank balances, recurring transactions, and credit card settlements.",
        },
        async () => {
            try {
                const data = await apiRequest<any>("/reports/projection");

                if (!data || !data.projection || data.projection.length === 0) {
                    return {
                        content: [{ type: "text", text: "No projection data available." }],
                    };
                }

                const summary = data.summary;
                const projection = data.projection;

                const lines = projection.filter((_: any, i: number) => i % 5 === 0 || i === projection.length - 1).map((p: any) => {
                    const date = new Date(p.date).toLocaleDateString("he-IL");
                    return `• ${date}: ${formatCurrency(p.totalBalance)}`;
                });

                const output = [
                    `📈 Balance Projection (Next 30 Days)`,
                    `Starting Balance: ${formatCurrency(summary.startingBalance)}`,
                    `Ending Balance: ${formatCurrency(summary.endingBalance)}`,
                    `Net Change: ${formatCurrency(summary.endingBalance - summary.startingBalance)}`,
                    "",
                    "--- Forecast Highlights ---",
                    ...lines,
                    "",
                    "--- Significant Upcoming Events ---",
                ];

                // Find days with significant changes or recurring events
                projection.forEach((p: any) => {
                    if (p.bankRecurring && p.bankRecurring.length > 0) {
                        const date = new Date(p.date).toLocaleDateString("he-IL");
                        p.bankRecurring.filter((r: any) => !isCardBill(r.name)).forEach((r: any) => {
                            output.push(`• ${date}: ${r.name} (${formatCurrency(r.amount)})`);
                        });
                    }
                    // Card bills paid from the bank are not listed: the card's own purchases already show them.
                    // The balances above still include them.
                });

                return {
                    content: [{ type: "text", text: output.join("\n") }],
                };
            } catch (error) {
                return {
                    content: [{ type: "text", text: `Error fetching balance projection: ${error}` }],
                };
            }
        }
    );

    // ============================================================================
    // WRITE TOOLS: let the user correct their data by talking to Claude.
    // Each one calls the same endpoint the app's own screens use.
    // ============================================================================
    const ok = (text: string) => ({ content: [{ type: "text" as const, text }] });

    server.registerTool(
        "update_transaction",
        {
            description:
                "Correct one transaction: its name, amount, income/expense, category, date or label (a free-text tag). " +
                "Use when the user says a transaction is wrong or wants to rename, re-date, re-categorize or tag it. " +
                "Get the id from search_transactions or get_all_transactions (format identifier|vendor). Changes only this one transaction. " +
                "To re-categorize every transaction of a merchant, use recategorize_merchant instead.",
            inputSchema: {
                id: z.string().min(3).describe("Transaction id, identifier|vendor"),
                name: z.string().min(1).max(100).optional().describe("New name"),
                amount: z.number().positive().optional().describe("New amount in ILS, as a positive number"),
                type: z.enum(["expense", "income"]).optional().describe("expense or income; keeps the current one if left out"),
                category: z.string().max(50).optional().describe("New category"),
                date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("New date, YYYY-MM-DD"),
                label: z.string().max(200).optional().describe("Label or note to put on the transaction; empty string clears it"),
            },
        },
        async ({ id, name, amount, type, category, date, label }) => {
            try {
                const path = `/transactions/${encodeURIComponent(id)}`;
                const current = await apiRequest<any>(path);
                if (!current) return ok(`No transaction with id ${id}.`);
                const body: Record<string, unknown> = {};
                if (name !== undefined) body.name = name;
                if (category !== undefined) body.category = category;
                if (date !== undefined) body.date = date;
                if (label !== undefined) body.notes = label;
                if (amount !== undefined || type !== undefined) {
                    const cur = Number(current.price) || 0;
                    const kind = type ?? (cur > 0 ? "income" : "expense");
                    body.price = signedManualPrice(amount ?? Math.abs(cur), kind);
                }
                if (!Object.keys(body).length) return ok("Nothing to change: give at least one field.");
                await apiRequest(path, { method: "PUT", body: JSON.stringify(body) });
                const changed = Object.keys(body).map((k) => (k === "notes" ? "label" : k === "price" ? "amount" : k)).join(", ");
                return ok(`Updated "${current.name}" (${new Date(current.date).toLocaleDateString("he-IL")}): ${changed}.`);
            } catch (error) {
                return ok(`Error updating transaction: ${error}`);
            }
        }
    );

    server.registerTool(
        "mark_one_time",
        {
            description:
                "Mark a charge (or income) as one-time, not recurring. Use whenever the user says something listed as recurring or fixed is " +
                "actually a one-off. It leaves the monthly recurring list and the 30-day balance projection; the transactions themselves stay. " +
                "Pass the name exactly as get_recurring_payments or get_balance_projection shows it. Undo with mark_recurring_again.",
            inputSchema: {
                name: z.string().min(1).describe("The charge's name exactly as listed"),
                account_number: z.string().optional().describe("Only for this account; leave out for all accounts"),
            },
        },
        async ({ name, account_number }) => {
            try {
                await apiRequest("/reports/non-recurring-exclusions", { method: "POST", body: JSON.stringify({ name, account_number }) });
                return ok(`"${name}" is now one-time: it no longer counts as a recurring charge or in the projection.`);
            } catch (error) {
                return ok(`Error marking as one-time: ${error}`);
            }
        }
    );

    server.registerTool(
        "mark_recurring_again",
        {
            description: "Undo mark_one_time: let a charge count as recurring again when it repeats.",
            inputSchema: {
                name: z.string().min(1).describe("The charge's name exactly as it was marked"),
                account_number: z.string().optional().describe("The account it was marked for, if one was given"),
            },
        },
        async ({ name, account_number }) => {
            try {
                await apiRequest("/reports/non-recurring-exclusions", { method: "DELETE", body: JSON.stringify({ name, account_number }) });
                return ok(`"${name}" can count as recurring again.`);
            } catch (error) {
                return ok(`Error undoing one-time mark: ${error}`);
            }
        }
    );

    server.registerTool(
        "recategorize_merchant",
        {
            description:
                "Move every transaction with this exact name (merchant) to a category, and by default keep a rule so future ones land there too. " +
                "Use when the user says a merchant always belongs to some category.",
            inputSchema: {
                description: z.string().min(1).describe("The merchant / transaction name exactly as shown"),
                category: z.string().min(1).max(50).describe("Target category"),
                create_rule: z.boolean().optional().describe("Keep a rule for future transactions (default true)"),
            },
        },
        async ({ description, category, create_rule = true }) => {
            try {
                await apiRequest("/categories/update-by-description", {
                    method: "POST",
                    body: JSON.stringify({ description, newCategory: category, createRule: create_rule }),
                });
                return ok(`All "${description}" transactions are now in ${category}${create_rule ? ", and future ones will be too" : ""}.`);
            } catch (error) {
                return ok(`Error re-categorizing: ${error}`);
            }
        }
    );

    server.registerTool(
        "set_budget",
        {
            description: "Set or change the monthly budget for one category, in ILS. Use when the user names a monthly limit for a category.",
            inputSchema: {
                category: z.string().min(1).max(50).describe("Category name"),
                limit: z.number().positive().describe("Monthly budget in ILS"),
            },
        },
        async ({ category, limit }) => {
            try {
                await apiRequest("/budgets", { method: "POST", body: JSON.stringify({ category, budget_limit: limit }) });
                return ok(`Budget for ${category} is now ${formatCurrency(limit)} a month.`);
            } catch (error) {
                return ok(`Error setting budget: ${error}`);
            }
        }
    );

    server.registerTool(
        "resolve_anomaly",
        {
            description:
                "Close an item from get_anomalies: 'normal' when the user says it's expected (e.g. a salary flagged as a subscription), " +
                "'acknowledged' when they've seen it, 'dismissed' to hide it. Take the id from get_anomalies.",
            inputSchema: {
                id: z.number().int().positive().describe("Anomaly id"),
                status: z.enum(["acknowledged", "dismissed", "normal"]).describe("New status"),
            },
        },
        async ({ id, status }) => {
            try {
                await apiRequest(`/anomalies/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
                return ok(`Anomaly ${id} marked ${status}.`);
            } catch (error) {
                return ok(`Error updating anomaly: ${error}`);
            }
        }
    );

    return server;
}
