'use client'

import { useState, useEffect, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { getSchedule, getScheduleLogs, pauseSchedule, resumeSchedule, triggerScheduleNow, cronToHuman } from '@/lib/scheduler'
import type { Schedule, ExecutionLog } from '@/lib/scheduler'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { FiGrid, FiUser, FiTarget, FiTrendingUp, FiMessageSquare, FiClock, FiPlus, FiTrash2, FiEdit, FiChevronLeft, FiChevronRight, FiAlertTriangle, FiCheck, FiRefreshCw, FiDollarSign, FiShield, FiActivity, FiStar, FiZap, FiArrowUp, FiArrowDown, FiPlay, FiPause } from 'react-icons/fi'
import { BarChart, Bar, LineChart, Line, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, Legend } from 'recharts'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const MANAGER_AGENT_ID = '6993285965a6fa76cd61714b'
const INSIGHT_AGENT_ID = '699328590c25ec1b99bc2242'
const SCHEDULE_ID = '69932862399dfadeac3776b8'

const CHART_COLORS = ['hsl(27,61%,26%)', 'hsl(43,75%,38%)', 'hsl(30,55%,25%)', 'hsl(35,45%,42%)', 'hsl(20,65%,35%)']

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface BillItem { name: string; amount: number }
interface ExpenseItem { category: string; amount: number; frequency: string }
interface GoalItem { id: string; name: string; targetAmount: number; deadline: string; currentProgress: number }

interface CategoryAnalysis { category: string; current_spending: number; recommended_spending: number; difference: number; health_status: string; percentage_of_income: number }
interface MicroSaving { category: string; suggestion: string; monthly_savings: number; yearly_savings: number }
interface SpendingAnalysis { category_analysis: CategoryAnalysis[]; micro_savings: MicroSaving[]; total_potential_monthly_savings: number; total_potential_yearly_savings: number; spending_health_summary: string }
interface EmergencyFund { safety_score: number; months_covered: number; alert_triggered: boolean; alert_message: string; recommendation: string }
interface GoalAnalysis { goal_name: string; target_amount: number; current_progress: number; required_monthly_savings: number; achievement_probability: number; months_to_achieve: number; recommendation: string }
interface RiskAndGoals { emergency_fund: EmergencyFund; goals_analysis: GoalAnalysis[]; overall_risk_assessment: string }
interface ProjectionSet { conservative: number; balanced: number; aggressive: number }
interface Projections { one_year: ProjectionSet; five_year: ProjectionSet; ten_year: ProjectionSet }
interface YearlyBreakdown { year: number; conservative_nominal: number; conservative_real: number; balanced_nominal: number; balanced_real: number; aggressive_nominal: number; aggressive_real: number }
interface Assumptions { inflation_rate: number; conservative_return: number; balanced_return: number; aggressive_return: number; monthly_contribution: number; current_savings: number }
interface FinancialAnalysis {
  discipline_score: number; daily_savings_target: number; monthly_savings_target: number
  spending_analysis: SpendingAnalysis; risk_and_goals: RiskAndGoals; projections: Projections
  yearly_breakdown: YearlyBreakdown[]; assumptions: Assumptions; analysis_summary: string
}

interface TrendExplanation { trend_title: string; explanation: string; trend_type: string }
interface ActionableTip { tip_title: string; tip_description: string }
interface AlertItem { alert_title: string; alert_message: string; severity: string }
interface InsightResponse {
  weekly_summary: string; trend_explanations: TrendExplanation[]; motivational_message: string
  actionable_tips: ActionableTip[]; alerts: AlertItem[]; generated_at: string
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const fmt = (n: number | undefined | null) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n ?? 0)

const fmtCompact = (n: number | undefined | null) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 }).format(n ?? 0)

const parseAgentResult = (apiResult: any) => {
  if (!apiResult?.success) return null
  const raw = apiResult?.response?.result
  if (!raw) return null
  if (typeof raw === 'string') {
    try { return JSON.parse(raw) } catch { return null }
  }
  return raw
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### ')) return <h4 key={i} className="font-semibold text-sm mt-3 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## ')) return <h3 key={i} className="font-semibold text-base mt-3 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# ')) return <h2 key={i} className="font-bold text-lg mt-4 mb-2">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* ')) return <li key={i} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line)) return <li key={i} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm">{formatInline(line)}</p>
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) => i % 2 === 1 ? <strong key={i} className="font-semibold">{part}</strong> : part)
}

function generateId() {
  return Math.random().toString(36).substring(2, 11)
}

// ---------------------------------------------------------------------------
// Sample Data
// ---------------------------------------------------------------------------
const SAMPLE_PROFILE = {
  income: 7500,
  bills: [
    { name: 'Rent', amount: 1800 },
    { name: 'Car Payment', amount: 450 },
    { name: 'Insurance', amount: 280 },
    { name: 'Phone', amount: 85 },
  ],
  expenses: [
    { category: 'Groceries', amount: 600, frequency: 'monthly' },
    { category: 'Dining Out', amount: 350, frequency: 'monthly' },
    { category: 'Transportation', amount: 200, frequency: 'monthly' },
    { category: 'Entertainment', amount: 150, frequency: 'monthly' },
    { category: 'Shopping', amount: 300, frequency: 'monthly' },
  ],
}

const SAMPLE_GOALS: GoalItem[] = [
  { id: 'g1', name: 'Emergency Fund', targetAmount: 25000, deadline: '2025-12-31', currentProgress: 8500 },
  { id: 'g2', name: 'Down Payment', targetAmount: 60000, deadline: '2027-06-30', currentProgress: 15000 },
  { id: 'g3', name: 'Vacation Fund', targetAmount: 5000, deadline: '2025-08-01', currentProgress: 2200 },
]

const SAMPLE_ANALYSIS: FinancialAnalysis = {
  discipline_score: 72,
  daily_savings_target: 42,
  monthly_savings_target: 1260,
  spending_analysis: {
    category_analysis: [
      { category: 'Housing', current_spending: 1800, recommended_spending: 1875, difference: 75, health_status: 'healthy', percentage_of_income: 24 },
      { category: 'Food', current_spending: 950, recommended_spending: 750, difference: -200, health_status: 'over', percentage_of_income: 12.7 },
      { category: 'Transportation', current_spending: 650, recommended_spending: 600, difference: -50, health_status: 'caution', percentage_of_income: 8.7 },
      { category: 'Entertainment', current_spending: 150, recommended_spending: 225, difference: 75, health_status: 'healthy', percentage_of_income: 2 },
      { category: 'Shopping', current_spending: 300, recommended_spending: 200, difference: -100, health_status: 'over', percentage_of_income: 4 },
    ],
    micro_savings: [
      { category: 'Dining Out', suggestion: 'Cook at home 2 more days per week', monthly_savings: 120, yearly_savings: 1440 },
      { category: 'Shopping', suggestion: 'Implement a 48-hour rule before purchases over $50', monthly_savings: 80, yearly_savings: 960 },
      { category: 'Subscriptions', suggestion: 'Audit and cancel unused subscriptions', monthly_savings: 35, yearly_savings: 420 },
    ],
    total_potential_monthly_savings: 235,
    total_potential_yearly_savings: 2820,
    spending_health_summary: 'Your overall spending is manageable but has room for improvement. Food and shopping categories exceed recommended levels. Focus on meal planning and mindful purchasing to redirect funds toward your goals.',
  },
  risk_and_goals: {
    emergency_fund: { safety_score: 45, months_covered: 1.8, alert_triggered: true, alert_message: 'Your emergency fund covers less than 3 months of expenses. This leaves you vulnerable to unexpected financial setbacks.', recommendation: 'Prioritize building your emergency fund to cover at least 3-6 months of living expenses before aggressively pursuing other goals.' },
    goals_analysis: [
      { goal_name: 'Emergency Fund', target_amount: 25000, current_progress: 8500, required_monthly_savings: 1375, achievement_probability: 62, months_to_achieve: 12, recommendation: 'Increase monthly contributions by $200 to stay on track.' },
      { goal_name: 'Down Payment', target_amount: 60000, current_progress: 15000, required_monthly_savings: 1607, achievement_probability: 48, months_to_achieve: 28, recommendation: 'Consider extending your timeline by 6 months or increasing income sources.' },
      { goal_name: 'Vacation Fund', target_amount: 5000, current_progress: 2200, required_monthly_savings: 560, achievement_probability: 85, months_to_achieve: 5, recommendation: 'You are well on track. Maintain current contribution rate.' },
    ],
    overall_risk_assessment: 'Moderate risk level. Your emergency fund is below recommended levels, but your income provides a reasonable buffer. Prioritize emergency savings while maintaining minimum contributions to other goals.',
  },
  projections: {
    one_year: { conservative: 23800, balanced: 25200, aggressive: 27100 },
    five_year: { conservative: 98500, balanced: 115000, aggressive: 135000 },
    ten_year: { conservative: 215000, balanced: 278000, aggressive: 365000 },
  },
  yearly_breakdown: [
    { year: 1, conservative_nominal: 23800, conservative_real: 23100, balanced_nominal: 25200, balanced_real: 24500, aggressive_nominal: 27100, aggressive_real: 26300 },
    { year: 2, conservative_nominal: 39200, conservative_real: 37000, balanced_nominal: 42800, balanced_real: 40400, aggressive_nominal: 47500, aggressive_real: 44900 },
    { year: 3, conservative_nominal: 55400, conservative_real: 50800, balanced_nominal: 62100, balanced_real: 56900, aggressive_nominal: 71200, aggressive_real: 65200 },
    { year: 4, conservative_nominal: 72400, conservative_real: 64500, balanced_nominal: 83200, balanced_real: 74100, aggressive_nominal: 98500, aggressive_real: 87700 },
    { year: 5, conservative_nominal: 98500, conservative_real: 85300, balanced_nominal: 115000, balanced_real: 99700, aggressive_nominal: 135000, aggressive_real: 117000 },
    { year: 6, conservative_nominal: 118000, conservative_real: 99300, balanced_nominal: 141000, balanced_real: 118800, aggressive_nominal: 169000, aggressive_real: 142300 },
    { year: 7, conservative_nominal: 139000, conservative_real: 113800, balanced_nominal: 169000, balanced_real: 138300, aggressive_nominal: 207000, aggressive_real: 169500 },
    { year: 8, conservative_nominal: 161000, conservative_real: 128000, balanced_nominal: 199000, balanced_real: 158200, aggressive_nominal: 249000, aggressive_real: 197900 },
    { year: 9, conservative_nominal: 184000, conservative_real: 142100, balanced_nominal: 236000, balanced_real: 182300, aggressive_nominal: 305000, aggressive_real: 235600 },
    { year: 10, conservative_nominal: 215000, conservative_real: 161300, balanced_nominal: 278000, balanced_real: 208500, aggressive_nominal: 365000, aggressive_real: 273800 },
  ],
  assumptions: { inflation_rate: 3.0, conservative_return: 5.0, balanced_return: 7.5, aggressive_return: 10.0, monthly_contribution: 1260, current_savings: 8500 },
  analysis_summary: 'Your financial health shows promise with a discipline score of 72/100. Key areas for improvement include building your emergency fund and reducing food and shopping expenditures. Your savings rate of 16.8% is good but should target 20%+ for optimal wealth building. Focus on the micro-savings opportunities identified to boost your monthly savings by $235 without significant lifestyle changes.',
}

const SAMPLE_INSIGHTS: InsightResponse = {
  weekly_summary: 'This week you stayed within budget in 3 of 5 spending categories. Your dining out expenses spiked by 15% compared to last week, driven by two restaurant visits. On the positive side, your grocery spending was 8% below average.',
  trend_explanations: [
    { trend_title: 'Dining Expenses Rising', explanation: 'Your dining out costs have increased 22% over the past month. This coincides with a pattern of increased weekend spending.', trend_type: 'negative' },
    { trend_title: 'Savings Rate Improving', explanation: 'Despite higher food costs, your overall savings rate improved from 15.2% to 16.8% thanks to reduced shopping impulse purchases.', trend_type: 'positive' },
    { trend_title: 'Transportation Costs Stable', explanation: 'Your transportation costs have remained consistent at approximately $650/month for the past 3 months.', trend_type: 'neutral' },
  ],
  motivational_message: 'You are making meaningful progress toward your financial goals. Every dollar saved today is working for your future self. Keep building those positive habits!',
  actionable_tips: [
    { tip_title: 'Meal Prep Sunday', tip_description: 'Dedicate 2 hours on Sunday to prepare lunches for the week. This alone could save you $80-120 per month on workday dining.' },
    { tip_title: 'Automate Savings', tip_description: 'Set up an automatic transfer of $315 every Friday to your emergency fund. Automating removes the temptation to spend.' },
    { tip_title: 'Review Subscriptions', tip_description: 'Audit all recurring charges this weekend. Cancel any service you haven\'t used in 30+ days. Average savings: $35/month.' },
  ],
  alerts: [
    { alert_title: 'Emergency Fund Below Target', alert_message: 'Your emergency fund covers only 1.8 months of expenses. Aim for 3-6 months of coverage.', severity: 'high' },
    { alert_title: 'Food Budget Exceeded', alert_message: 'Your food spending this month is already at 87% of your monthly budget with 10 days remaining.', severity: 'medium' },
  ],
  generated_at: '2025-02-16T10:30:00Z',
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function DisciplineGauge({ score }: { score: number }) {
  const radius = 54
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (score / 100) * circumference
  const color = score >= 80 ? 'hsl(142,60%,40%)' : score >= 60 ? 'hsl(43,75%,38%)' : 'hsl(0,65%,50%)'
  return (
    <div className="relative w-32 h-32 mx-auto">
      <svg className="w-32 h-32 -rotate-90" viewBox="0 0 120 120">
        <circle cx="60" cy="60" r={radius} fill="none" stroke="hsl(var(--muted))" strokeWidth="8" />
        <circle cx="60" cy="60" r={radius} fill="none" stroke={color} strokeWidth="8" strokeDasharray={circumference} strokeDashoffset={offset} strokeLinecap="round" className="transition-all duration-1000" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-bold font-serif text-foreground">{score}</span>
        <span className="text-xs text-muted-foreground">/ 100</span>
      </div>
    </div>
  )
}

function StatCard({ icon, label, value, subtitle }: { icon: React.ReactNode; label: string; value: string; subtitle?: string }) {
  return (
    <Card className="shadow-sm hover:shadow-md transition-shadow duration-300">
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground uppercase tracking-wide">{label}</p>
            <p className="text-xl font-bold font-serif text-foreground">{value}</p>
            {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          <div className="p-2 rounded-lg bg-primary/10 text-primary">{icon}</div>
        </div>
      </CardContent>
    </Card>
  )
}

function HealthBadge({ status }: { status: string }) {
  const s = (status ?? '').toLowerCase()
  if (s === 'healthy' || s === 'good') return <Badge className="bg-green-100 text-green-800 border-green-200 hover:bg-green-100">Healthy</Badge>
  if (s === 'over' || s === 'bad') return <Badge className="bg-red-100 text-red-800 border-red-200 hover:bg-red-100">Over Budget</Badge>
  if (s === 'caution' || s === 'warning') return <Badge className="bg-yellow-100 text-yellow-800 border-yellow-200 hover:bg-yellow-100">Caution</Badge>
  return <Badge variant="secondary">{status ?? 'Unknown'}</Badge>
}

function SeverityBadge({ severity }: { severity: string }) {
  const s = (severity ?? '').toLowerCase()
  if (s === 'high' || s === 'critical') return <Badge className="bg-red-100 text-red-800 border-red-200 hover:bg-red-100">High</Badge>
  if (s === 'medium') return <Badge className="bg-yellow-100 text-yellow-800 border-yellow-200 hover:bg-yellow-100">Medium</Badge>
  return <Badge className="bg-blue-100 text-blue-800 border-blue-200 hover:bg-blue-100">Low</Badge>
}

function TrendBadge({ type }: { type: string }) {
  const t = (type ?? '').toLowerCase()
  if (t === 'positive') return <Badge className="bg-green-100 text-green-800 border-green-200 hover:bg-green-100"><FiArrowUp className="w-3 h-3 mr-1" />Positive</Badge>
  if (t === 'negative') return <Badge className="bg-red-100 text-red-800 border-red-200 hover:bg-red-100"><FiArrowDown className="w-3 h-3 mr-1" />Negative</Badge>
  return <Badge className="bg-gray-100 text-gray-700 border-gray-200 hover:bg-gray-100"><FiActivity className="w-3 h-3 mr-1" />Neutral</Badge>
}

function EmptyState({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="p-4 rounded-full bg-muted mb-4">{icon}</div>
      <h3 className="text-lg font-semibold font-serif text-foreground mb-2">{title}</h3>
      <p className="text-sm text-muted-foreground max-w-md">{description}</p>
    </div>
  )
}

function LoadingSkeleton() {
  return (
    <div className="space-y-4 p-6">
      <Skeleton className="h-8 w-48" />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-24 rounded-lg" />)}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Skeleton className="h-64 rounded-lg" />
        <Skeleton className="h-64 rounded-lg" />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main Page
// ---------------------------------------------------------------------------
export default function Page() {
  // Navigation
  const [activeScreen, setActiveScreen] = useState('dashboard')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [sampleData, setSampleData] = useState(false)

  // Financial profile
  const [financialProfile, setFinancialProfile] = useState<{ income: number; bills: BillItem[]; expenses: ExpenseItem[] }>({ income: 0, bills: [], expenses: [] })
  const [currentSavings, setCurrentSavings] = useState(0)
  const [goals, setGoals] = useState<GoalItem[]>([])

  // Analysis results
  const [analysisResult, setAnalysisResult] = useState<FinancialAnalysis | null>(null)
  const [insightResult, setInsightResult] = useState<InsightResponse | null>(null)

  // Loading / error
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [isInsightLoading, setIsInsightLoading] = useState(false)
  const [analysisError, setAnalysisError] = useState<string | null>(null)
  const [insightError, setInsightError] = useState<string | null>(null)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  // Schedule
  const [scheduleData, setScheduleData] = useState<Schedule | null>(null)
  const [scheduleLogs, setScheduleLogs] = useState<ExecutionLog[]>([])
  const [scheduleLoading, setScheduleLoading] = useState(false)
  const [scheduleError, setScheduleError] = useState<string | null>(null)

  // Goals form
  const [showGoalForm, setShowGoalForm] = useState(false)
  const [editingGoal, setEditingGoal] = useState<GoalItem | null>(null)
  const [goalForm, setGoalForm] = useState({ name: '', targetAmount: '', deadline: '', currentProgress: '' })

  // Projections view
  const [projTimeframe, setProjTimeframe] = useState<'1Y' | '5Y' | '10Y'>('5Y')
  const [projMode, setProjMode] = useState<'conservative' | 'balanced' | 'aggressive'>('balanced')

  // Derived data based on sample toggle
  const effectiveProfile = sampleData ? SAMPLE_PROFILE : financialProfile
  const effectiveSavings = sampleData ? 8500 : currentSavings
  const effectiveGoals = sampleData ? SAMPLE_GOALS : goals
  const effectiveAnalysis = sampleData ? SAMPLE_ANALYSIS : analysisResult
  const effectiveInsights = sampleData ? SAMPLE_INSIGHTS : insightResult

  // ---- Handlers ----
  const handleAnalyze = useCallback(async () => {
    const prof = effectiveProfile
    if (!prof.income) return
    setIsAnalyzing(true)
    setAnalysisError(null)
    setActiveAgentId(MANAGER_AGENT_ID)
    try {
      const message = JSON.stringify({
        monthly_income: prof.income,
        fixed_bills: prof.bills,
        expenses: prof.expenses,
        current_savings: effectiveSavings,
        goals: effectiveGoals.map(g => ({ name: g.name, target_amount: g.targetAmount, deadline: g.deadline })),
      })
      const result = await callAIAgent(message, MANAGER_AGENT_ID)
      const parsed = parseAgentResult(result)
      if (parsed) {
        setAnalysisResult(parsed)
      } else {
        setAnalysisError('Failed to parse analysis results. Please try again.')
      }
    } catch {
      setAnalysisError('An error occurred during analysis. Please try again.')
    }
    setIsAnalyzing(false)
    setActiveAgentId(null)
  }, [effectiveProfile, effectiveSavings, effectiveGoals])

  const handleGetInsights = useCallback(async () => {
    setIsInsightLoading(true)
    setInsightError(null)
    setActiveAgentId(INSIGHT_AGENT_ID)
    try {
      const message = JSON.stringify({
        financial_data: { income: effectiveProfile.income, expenses: effectiveProfile.expenses, savings: effectiveSavings },
        analysis: effectiveAnalysis ? { discipline_score: effectiveAnalysis.discipline_score, spending_summary: effectiveAnalysis.spending_analysis?.spending_health_summary } : null,
        goals: effectiveGoals.map(g => ({ name: g.name, target_amount: g.targetAmount })),
      })
      const result = await callAIAgent(message, INSIGHT_AGENT_ID)
      const parsed = parseAgentResult(result)
      if (parsed) {
        setInsightResult(parsed)
      } else {
        setInsightError('Failed to parse insight results. Please try again.')
      }
    } catch {
      setInsightError('An error occurred fetching insights. Please try again.')
    }
    setIsInsightLoading(false)
    setActiveAgentId(null)
  }, [effectiveProfile, effectiveSavings, effectiveAnalysis, effectiveGoals])

  const fetchScheduleData = useCallback(async () => {
    setScheduleLoading(true)
    setScheduleError(null)
    try {
      const [schedRes, logRes] = await Promise.all([
        getSchedule(SCHEDULE_ID),
        getScheduleLogs(SCHEDULE_ID, { limit: 10 }),
      ])
      if (schedRes.success && schedRes.schedule) setScheduleData(schedRes.schedule)
      else setScheduleError(schedRes.error ?? 'Failed to load schedule')
      if (logRes.success) setScheduleLogs(logRes.executions)
    } catch {
      setScheduleError('Network error loading schedule data.')
    }
    setScheduleLoading(false)
  }, [])

  const handleToggleSchedule = useCallback(async () => {
    if (!scheduleData) return
    setScheduleLoading(true)
    try {
      const result = scheduleData.is_active
        ? await pauseSchedule(SCHEDULE_ID)
        : await resumeSchedule(SCHEDULE_ID)
      if (result.success) {
        setScheduleData(prev => prev ? { ...prev, is_active: !prev.is_active } : prev)
      } else {
        setScheduleError('Failed to toggle schedule.')
      }
    } catch {
      setScheduleError('Error toggling schedule.')
    }
    setScheduleLoading(false)
  }, [scheduleData])

  const handleTriggerNow = useCallback(async () => {
    setScheduleLoading(true)
    try {
      await triggerScheduleNow(SCHEDULE_ID)
    } catch {
      setScheduleError('Error triggering schedule.')
    }
    setScheduleLoading(false)
  }, [])

  // Load schedule data when navigating to schedule screen
  useEffect(() => {
    if (activeScreen === 'schedule') fetchScheduleData()
  }, [activeScreen, fetchScheduleData])

  // ---- Goal form ----
  const handleSaveGoal = () => {
    const name = goalForm.name.trim()
    const targetAmount = parseFloat(goalForm.targetAmount)
    if (!name || isNaN(targetAmount) || targetAmount <= 0) return

    if (editingGoal) {
      setGoals(prev => prev.map(g => g.id === editingGoal.id ? { ...g, name, targetAmount, deadline: goalForm.deadline, currentProgress: parseFloat(goalForm.currentProgress) || 0 } : g))
    } else {
      setGoals(prev => [...prev, { id: generateId(), name, targetAmount, deadline: goalForm.deadline, currentProgress: parseFloat(goalForm.currentProgress) || 0 }])
    }
    setGoalForm({ name: '', targetAmount: '', deadline: '', currentProgress: '' })
    setShowGoalForm(false)
    setEditingGoal(null)
  }

  const handleEditGoal = (goal: GoalItem) => {
    setEditingGoal(goal)
    setGoalForm({ name: goal.name, targetAmount: String(goal.targetAmount), deadline: goal.deadline, currentProgress: String(goal.currentProgress) })
    setShowGoalForm(true)
  }

  const handleDeleteGoal = (id: string) => {
    setGoals(prev => prev.filter(g => g.id !== id))
  }

  // Profile bill / expense management
  const addBill = () => setFinancialProfile(prev => ({ ...prev, bills: [...prev.bills, { name: '', amount: 0 }] }))
  const removeBill = (idx: number) => setFinancialProfile(prev => ({ ...prev, bills: prev.bills.filter((_, i) => i !== idx) }))
  const updateBill = (idx: number, field: keyof BillItem, value: string) =>
    setFinancialProfile(prev => ({ ...prev, bills: prev.bills.map((b, i) => i === idx ? { ...b, [field]: field === 'amount' ? (parseFloat(value) || 0) : value } : b) }))

  const addExpense = () => setFinancialProfile(prev => ({ ...prev, expenses: [...prev.expenses, { category: '', amount: 0, frequency: 'monthly' }] }))
  const removeExpense = (idx: number) => setFinancialProfile(prev => ({ ...prev, expenses: prev.expenses.filter((_, i) => i !== idx) }))
  const updateExpense = (idx: number, field: keyof ExpenseItem, value: string) =>
    setFinancialProfile(prev => ({ ...prev, expenses: prev.expenses.map((e, i) => i === idx ? { ...e, [field]: field === 'amount' ? (parseFloat(value) || 0) : value } : e) }))

  // ---- Navigation items ----
  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: <FiGrid className="w-5 h-5" /> },
    { id: 'profile', label: 'Financial Profile', icon: <FiUser className="w-5 h-5" /> },
    { id: 'goals', label: 'Goals', icon: <FiTarget className="w-5 h-5" /> },
    { id: 'projections', label: 'Projections', icon: <FiTrendingUp className="w-5 h-5" /> },
    { id: 'insights', label: 'Insights', icon: <FiMessageSquare className="w-5 h-5" /> },
    { id: 'schedule', label: 'Schedule', icon: <FiClock className="w-5 h-5" /> },
  ]

  // ---- Projection chart data ----
  const projChartData = Array.isArray(effectiveAnalysis?.yearly_breakdown)
    ? effectiveAnalysis.yearly_breakdown.map(y => ({
        year: `Year ${y?.year ?? ''}`,
        conservative: y?.conservative_nominal ?? 0,
        balanced: y?.balanced_nominal ?? 0,
        aggressive: y?.aggressive_nominal ?? 0,
      }))
    : []

  const filteredProjData = projTimeframe === '1Y' ? projChartData.slice(0, 1) : projTimeframe === '5Y' ? projChartData.slice(0, 5) : projChartData

  // Spending bar chart data
  const spendingChartData = Array.isArray(effectiveAnalysis?.spending_analysis?.category_analysis)
    ? effectiveAnalysis.spending_analysis.category_analysis.map(c => ({
        name: c?.category ?? '',
        current: c?.current_spending ?? 0,
        recommended: c?.recommended_spending ?? 0,
      }))
    : []

  // ---- Render screens ----
  const renderDashboard = () => {
    if (isAnalyzing) return <LoadingSkeleton />
    if (!effectiveAnalysis) {
      return (
        <div className="p-6 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold font-serif text-foreground">Dashboard</h2>
            <Button onClick={handleAnalyze} disabled={!effectiveProfile.income} className="bg-primary text-primary-foreground hover:bg-primary/90">
              <FiActivity className="w-4 h-4 mr-2" />Analyze My Finances
            </Button>
          </div>
          <EmptyState icon={<FiTrendingUp className="w-8 h-8 text-muted-foreground" />} title="No Analysis Yet" description="Set up your Financial Profile and Goals first, then click Analyze My Finances to get a complete breakdown of your financial health." />
        </div>
      )
    }

    const emergencyFund = effectiveAnalysis?.risk_and_goals?.emergency_fund
    const goalsAnalysis = Array.isArray(effectiveAnalysis?.risk_and_goals?.goals_analysis) ? effectiveAnalysis.risk_and_goals.goals_analysis : []

    return (
      <ScrollArea className="h-full">
        <div className="p-6 space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between flex-wrap gap-4">
            <h2 className="text-2xl font-bold font-serif text-foreground">Dashboard</h2>
            <Button onClick={handleAnalyze} disabled={!effectiveProfile.income && !sampleData} className="bg-primary text-primary-foreground hover:bg-primary/90">
              <FiRefreshCw className={`w-4 h-4 mr-2 ${isAnalyzing ? 'animate-spin' : ''}`} />Analyze My Finances
            </Button>
          </div>

          {/* Error banner */}
          {analysisError && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-center gap-3">
              <FiAlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
              <p className="text-sm text-red-800">{analysisError}</p>
              <Button variant="outline" size="sm" onClick={handleAnalyze} className="ml-auto shrink-0">Retry</Button>
            </div>
          )}

          {/* Emergency alert */}
          {emergencyFund?.alert_triggered && (
            <div className="p-4 bg-red-50 border border-red-300 rounded-lg flex items-start gap-3">
              <FiAlertTriangle className="w-5 h-5 text-red-600 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-red-800">Emergency Fund Alert</p>
                <p className="text-sm text-red-700 mt-1">{emergencyFund?.alert_message ?? ''}</p>
              </div>
            </div>
          )}

          {/* Stat cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard icon={<FiDollarSign className="w-5 h-5" />} label="Daily Savings Target" value={fmt(effectiveAnalysis?.daily_savings_target)} subtitle="per day to meet goals" />
            <Card className="shadow-sm hover:shadow-md transition-shadow duration-300">
              <CardContent className="p-5">
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-2">Discipline Score</p>
                <DisciplineGauge score={effectiveAnalysis?.discipline_score ?? 0} />
              </CardContent>
            </Card>
            <StatCard icon={<FiShield className="w-5 h-5" />} label="Emergency Fund Score" value={`${emergencyFund?.safety_score ?? 0}/100`} subtitle={`${emergencyFund?.months_covered ?? 0} months covered`} />
            <StatCard icon={<FiStar className="w-5 h-5" />} label="Monthly Savings Target" value={fmt(effectiveAnalysis?.monthly_savings_target)} subtitle={`${fmt(effectiveAnalysis?.spending_analysis?.total_potential_monthly_savings)} potential extra`} />
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Spending by category */}
            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-serif">Spending vs Recommended</CardTitle>
              </CardHeader>
              <CardContent>
                {spendingChartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={spendingChartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                      <YAxis tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                      <RechartsTooltip formatter={(v: number) => fmt(v)} contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="current" name="Current" fill={CHART_COLORS[0]} radius={[4, 4, 0, 0]} />
                      <Bar dataKey="recommended" name="Recommended" fill={CHART_COLORS[1]} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="text-sm text-muted-foreground text-center py-12">No spending data available</p>
                )}
              </CardContent>
            </Card>

            {/* Projection trend line */}
            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-serif">Growth Projection (5 Year)</CardTitle>
              </CardHeader>
              <CardContent>
                {projChartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart data={projChartData.slice(0, 5)} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis dataKey="year" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                      <YAxis tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" tickFormatter={(v) => fmtCompact(v)} />
                      <RechartsTooltip formatter={(v: number) => fmt(v)} contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Line type="monotone" dataKey="conservative" name="Conservative" stroke={CHART_COLORS[2]} strokeWidth={2} dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="balanced" name="Balanced" stroke={CHART_COLORS[1]} strokeWidth={2} dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="aggressive" name="Aggressive" stroke={CHART_COLORS[4]} strokeWidth={2} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="text-sm text-muted-foreground text-center py-12">No projection data available</p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Analysis summary */}
          {effectiveAnalysis?.analysis_summary && (
            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-serif">Analysis Summary</CardTitle>
              </CardHeader>
              <CardContent>{renderMarkdown(effectiveAnalysis.analysis_summary)}</CardContent>
            </Card>
          )}

          {/* Spending category cards + micro savings */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-serif">Spending Categories</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {Array.isArray(effectiveAnalysis?.spending_analysis?.category_analysis) && effectiveAnalysis.spending_analysis.category_analysis.map((cat, i) => (
                  <div key={i} className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
                    <div>
                      <p className="text-sm font-medium text-foreground">{cat?.category ?? ''}</p>
                      <p className="text-xs text-muted-foreground">{cat?.percentage_of_income ?? 0}% of income</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="text-sm font-medium text-foreground">{fmt(cat?.current_spending)}</p>
                        <p className="text-xs text-muted-foreground">rec: {fmt(cat?.recommended_spending)}</p>
                      </div>
                      <HealthBadge status={cat?.health_status ?? ''} />
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-serif">Goal Snapshots</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {goalsAnalysis.length > 0 ? goalsAnalysis.map((ga, i) => {
                  const pct = (ga?.target_amount ?? 0) > 0 ? Math.round(((ga?.current_progress ?? 0) / (ga?.target_amount ?? 1)) * 100) : 0
                  return (
                    <div key={i} className="p-3 rounded-lg bg-muted/50 space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-medium text-foreground">{ga?.goal_name ?? ''}</p>
                        <Badge variant="secondary">{ga?.achievement_probability ?? 0}% likely</Badge>
                      </div>
                      <Progress value={Math.min(pct, 100)} className="h-2" />
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>{fmt(ga?.current_progress)} saved</span>
                        <span>{fmt(ga?.target_amount)} target</span>
                      </div>
                    </div>
                  )
                }) : (
                  <p className="text-sm text-muted-foreground text-center py-4">No goals analyzed yet</p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Micro savings tips */}
          {Array.isArray(effectiveAnalysis?.spending_analysis?.micro_savings) && effectiveAnalysis.spending_analysis.micro_savings.length > 0 && (
            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-serif">Micro-Savings Opportunities</CardTitle>
                <CardDescription>Small changes that add up to {fmt(effectiveAnalysis?.spending_analysis?.total_potential_yearly_savings)} per year</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {effectiveAnalysis.spending_analysis.micro_savings.map((ms, i) => (
                    <div key={i} className="p-4 rounded-lg border border-border bg-card space-y-2">
                      <div className="flex items-center gap-2">
                        <FiZap className="w-4 h-4 text-primary" />
                        <p className="text-sm font-medium text-foreground">{ms?.category ?? ''}</p>
                      </div>
                      <p className="text-xs text-muted-foreground">{ms?.suggestion ?? ''}</p>
                      <div className="flex gap-4 text-xs">
                        <span className="text-green-700 font-medium">{fmt(ms?.monthly_savings)}/mo</span>
                        <span className="text-green-700 font-medium">{fmt(ms?.yearly_savings)}/yr</span>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Risk assessment */}
          {effectiveAnalysis?.risk_and_goals?.overall_risk_assessment && (
            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-serif">Overall Risk Assessment</CardTitle>
              </CardHeader>
              <CardContent>{renderMarkdown(effectiveAnalysis.risk_and_goals.overall_risk_assessment)}</CardContent>
            </Card>
          )}

          {/* Emergency fund recommendation */}
          {emergencyFund?.recommendation && (
            <Card className="shadow-sm border-l-4 border-l-primary">
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Emergency Fund Recommendation</p>
                <p className="text-sm text-foreground">{emergencyFund.recommendation}</p>
              </CardContent>
            </Card>
          )}
        </div>
      </ScrollArea>
    )
  }

  const renderProfile = () => {
    const prof = sampleData ? SAMPLE_PROFILE : financialProfile
    const sav = sampleData ? 8500 : currentSavings
    return (
      <ScrollArea className="h-full">
        <div className="p-6 space-y-6">
          <h2 className="text-2xl font-bold font-serif text-foreground">Financial Profile</h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Left column */}
            <div className="space-y-6">
              <Card className="shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-serif">Income & Savings</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label>Monthly Income</Label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                      <Input type="number" placeholder="0.00" className="pl-7" value={sampleData ? prof.income : (financialProfile.income || '')} onChange={(e) => setFinancialProfile(prev => ({ ...prev, income: parseFloat(e.target.value) || 0 }))} disabled={sampleData} />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>Current Savings</Label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                      <Input type="number" placeholder="0.00" className="pl-7" value={sampleData ? sav : (currentSavings || '')} onChange={(e) => setCurrentSavings(parseFloat(e.target.value) || 0)} disabled={sampleData} />
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="shadow-sm">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base font-serif">Fixed Bills</CardTitle>
                    {!sampleData && (
                      <Button variant="outline" size="sm" onClick={addBill}><FiPlus className="w-4 h-4 mr-1" />Add</Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {(sampleData ? prof.bills : financialProfile.bills).map((bill, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <Input placeholder="Bill name" value={bill.name} onChange={(e) => updateBill(idx, 'name', e.target.value)} disabled={sampleData} className="flex-1" />
                      <div className="relative w-28">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                        <Input type="number" placeholder="0" className="pl-7" value={bill.amount || ''} onChange={(e) => updateBill(idx, 'amount', e.target.value)} disabled={sampleData} />
                      </div>
                      {!sampleData && (
                        <Button variant="ghost" size="sm" onClick={() => removeBill(idx)} className="text-red-500 hover:text-red-700 hover:bg-red-50 shrink-0 px-2"><FiTrash2 className="w-4 h-4" /></Button>
                      )}
                    </div>
                  ))}
                  {!sampleData && financialProfile.bills.length === 0 && (
                    <p className="text-sm text-muted-foreground text-center py-3">No bills added yet. Click Add to start.</p>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Right column */}
            <div className="space-y-6">
              <Card className="shadow-sm">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base font-serif">Expense Categories</CardTitle>
                    {!sampleData && (
                      <Button variant="outline" size="sm" onClick={addExpense}><FiPlus className="w-4 h-4 mr-1" />Add</Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {(sampleData ? prof.expenses : financialProfile.expenses).map((exp, idx) => (
                    <div key={idx} className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                      <Input placeholder="Category" value={exp.category} onChange={(e) => updateExpense(idx, 'category', e.target.value)} disabled={sampleData} className="flex-1 min-w-[120px]" />
                      <div className="relative w-28">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                        <Input type="number" placeholder="0" className="pl-7" value={exp.amount || ''} onChange={(e) => updateExpense(idx, 'amount', e.target.value)} disabled={sampleData} />
                      </div>
                      <Select value={exp.frequency} onValueChange={(v) => updateExpense(idx, 'frequency', v)} disabled={sampleData}>
                        <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="daily">Daily</SelectItem>
                          <SelectItem value="weekly">Weekly</SelectItem>
                          <SelectItem value="monthly">Monthly</SelectItem>
                        </SelectContent>
                      </Select>
                      {!sampleData && (
                        <Button variant="ghost" size="sm" onClick={() => removeExpense(idx)} className="text-red-500 hover:text-red-700 hover:bg-red-50 shrink-0 px-2"><FiTrash2 className="w-4 h-4" /></Button>
                      )}
                    </div>
                  ))}
                  {!sampleData && financialProfile.expenses.length === 0 && (
                    <p className="text-sm text-muted-foreground text-center py-3">No expenses added yet. Click Add to start.</p>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Profile summary */}
          <Card className="shadow-sm bg-muted/30">
            <CardContent className="p-4">
              <div className="flex items-center justify-between flex-wrap gap-4">
                <div className="flex gap-6 flex-wrap text-sm">
                  <div><span className="text-muted-foreground">Income:</span> <span className="font-medium text-foreground">{fmt(prof.income)}</span></div>
                  <div><span className="text-muted-foreground">Bills:</span> <span className="font-medium text-foreground">{fmt((sampleData ? prof.bills : financialProfile.bills).reduce((s, b) => s + (b?.amount ?? 0), 0))}</span></div>
                  <div><span className="text-muted-foreground">Expenses:</span> <span className="font-medium text-foreground">{fmt((sampleData ? prof.expenses : financialProfile.expenses).reduce((s, e) => s + (e?.amount ?? 0), 0))}</span></div>
                  <div><span className="text-muted-foreground">Savings:</span> <span className="font-medium text-foreground">{fmt(sav)}</span></div>
                </div>
                {!sampleData && (
                  <Badge className="bg-green-100 text-green-800 border-green-200 hover:bg-green-100"><FiCheck className="w-3 h-3 mr-1" />Profile Saved Locally</Badge>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </ScrollArea>
    )
  }

  const renderGoals = () => {
    const gls = sampleData ? SAMPLE_GOALS : goals
    const goalsAnalysis = Array.isArray(effectiveAnalysis?.risk_and_goals?.goals_analysis) ? effectiveAnalysis.risk_and_goals.goals_analysis : []

    return (
      <ScrollArea className="h-full">
        <div className="p-6 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold font-serif text-foreground">Financial Goals</h2>
            {!sampleData && (
              <Button onClick={() => { setEditingGoal(null); setGoalForm({ name: '', targetAmount: '', deadline: '', currentProgress: '' }); setShowGoalForm(true) }} className="bg-primary text-primary-foreground hover:bg-primary/90">
                <FiPlus className="w-4 h-4 mr-2" />Add Goal
              </Button>
            )}
          </div>

          {/* Goal form */}
          {showGoalForm && !sampleData && (
            <Card className="shadow-sm border-primary/30">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-serif">{editingGoal ? 'Edit Goal' : 'New Goal'}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Goal Name</Label>
                    <Input placeholder="e.g., Emergency Fund" value={goalForm.name} onChange={(e) => setGoalForm(prev => ({ ...prev, name: e.target.value }))} />
                  </div>
                  <div className="space-y-2">
                    <Label>Target Amount</Label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                      <Input type="number" placeholder="0.00" className="pl-7" value={goalForm.targetAmount} onChange={(e) => setGoalForm(prev => ({ ...prev, targetAmount: e.target.value }))} />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>Deadline</Label>
                    <Input type="date" value={goalForm.deadline} onChange={(e) => setGoalForm(prev => ({ ...prev, deadline: e.target.value }))} />
                  </div>
                  <div className="space-y-2">
                    <Label>Current Progress</Label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                      <Input type="number" placeholder="0.00" className="pl-7" value={goalForm.currentProgress} onChange={(e) => setGoalForm(prev => ({ ...prev, currentProgress: e.target.value }))} />
                    </div>
                  </div>
                </div>
                <div className="flex gap-2 justify-end">
                  <Button variant="outline" onClick={() => { setShowGoalForm(false); setEditingGoal(null) }}>Cancel</Button>
                  <Button onClick={handleSaveGoal} className="bg-primary text-primary-foreground hover:bg-primary/90">{editingGoal ? 'Update' : 'Add'} Goal</Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Goals grid */}
          {gls.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {gls.map(goal => {
                const pct = goal.targetAmount > 0 ? Math.round((goal.currentProgress / goal.targetAmount) * 100) : 0
                const analysis = goalsAnalysis.find(ga => (ga?.goal_name ?? '').toLowerCase() === goal.name.toLowerCase())
                return (
                  <Card key={goal.id} className="shadow-sm hover:shadow-md transition-shadow duration-300">
                    <CardContent className="p-5 space-y-4">
                      <div className="flex items-start justify-between">
                        <div>
                          <h3 className="font-semibold text-foreground font-serif">{goal.name}</h3>
                          {goal.deadline && <p className="text-xs text-muted-foreground mt-1">Deadline: {goal.deadline}</p>}
                        </div>
                        {analysis && <Badge variant="secondary">{analysis.achievement_probability ?? 0}%</Badge>}
                      </div>
                      <div>
                        <div className="flex justify-between text-xs text-muted-foreground mb-1">
                          <span>{fmt(goal.currentProgress)}</span>
                          <span>{fmt(goal.targetAmount)}</span>
                        </div>
                        <Progress value={Math.min(pct, 100)} className="h-2" />
                        <p className="text-xs text-muted-foreground mt-1">{pct}% complete</p>
                      </div>
                      {analysis && (
                        <div className="space-y-2 pt-2 border-t border-border">
                          <div className="flex justify-between text-xs">
                            <span className="text-muted-foreground">Monthly needed:</span>
                            <span className="font-medium text-foreground">{fmt(analysis.required_monthly_savings)}</span>
                          </div>
                          <div className="flex justify-between text-xs">
                            <span className="text-muted-foreground">Time to achieve:</span>
                            <span className="font-medium text-foreground">{analysis.months_to_achieve ?? 0} months</span>
                          </div>
                          {analysis.recommendation && <p className="text-xs text-muted-foreground italic mt-1">{analysis.recommendation}</p>}
                        </div>
                      )}
                      {!sampleData && (
                        <div className="flex gap-2 pt-2">
                          <Button variant="outline" size="sm" onClick={() => handleEditGoal(goal)} className="flex-1"><FiEdit className="w-3 h-3 mr-1" />Edit</Button>
                          <Button variant="outline" size="sm" onClick={() => handleDeleteGoal(goal.id)} className="text-red-500 hover:text-red-700 hover:bg-red-50 flex-1"><FiTrash2 className="w-3 h-3 mr-1" />Delete</Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          ) : (
            <EmptyState icon={<FiTarget className="w-8 h-8 text-muted-foreground" />} title="No Goals Set" description="Add your financial goals to track progress and get personalized recommendations." />
          )}
        </div>
      </ScrollArea>
    )
  }

  const renderProjections = () => {
    if (!effectiveAnalysis) {
      return (
        <div className="p-6">
          <h2 className="text-2xl font-bold font-serif text-foreground mb-6">Projections</h2>
          <EmptyState icon={<FiTrendingUp className="w-8 h-8 text-muted-foreground" />} title="No Projections Available" description="Run a financial analysis first to see projected growth scenarios." />
        </div>
      )
    }

    const projections = effectiveAnalysis?.projections
    const assumptions = effectiveAnalysis?.assumptions
    const selectedProjection = projTimeframe === '1Y' ? projections?.one_year : projTimeframe === '5Y' ? projections?.five_year : projections?.ten_year
    const modeValue = selectedProjection?.[projMode] ?? 0

    return (
      <ScrollArea className="h-full">
        <div className="p-6 space-y-6">
          <h2 className="text-2xl font-bold font-serif text-foreground">Projections</h2>

          {/* Toggle controls */}
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <Label className="text-sm text-muted-foreground">Timeframe:</Label>
              <div className="flex rounded-lg border border-border overflow-hidden">
                {(['1Y', '5Y', '10Y'] as const).map(tf => (
                  <button key={tf} onClick={() => setProjTimeframe(tf)} className={`px-4 py-2 text-sm font-medium transition-colors ${projTimeframe === tf ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground hover:bg-muted'}`}>{tf}</button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Label className="text-sm text-muted-foreground">Strategy:</Label>
              <div className="flex rounded-lg border border-border overflow-hidden">
                {(['conservative', 'balanced', 'aggressive'] as const).map(m => (
                  <button key={m} onClick={() => setProjMode(m)} className={`px-4 py-2 text-sm font-medium capitalize transition-colors ${projMode === m ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground hover:bg-muted'}`}>{m}</button>
                ))}
              </div>
            </div>
          </div>

          {/* Highlighted projection */}
          <Card className="shadow-sm bg-primary/5 border-primary/20">
            <CardContent className="p-6 text-center">
              <p className="text-sm text-muted-foreground mb-1 uppercase tracking-wide">{projTimeframe === '1Y' ? '1-Year' : projTimeframe === '5Y' ? '5-Year' : '10-Year'} {projMode} Projection</p>
              <p className="text-4xl font-bold font-serif text-foreground">{fmt(modeValue)}</p>
              <p className="text-xs text-muted-foreground mt-2">Based on {assumptions?.monthly_contribution ? fmt(assumptions.monthly_contribution) : '$0'}/month contributions</p>
            </CardContent>
          </Card>

          {/* All three projections for selected timeframe */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className={`shadow-sm transition-shadow ${projMode === 'conservative' ? 'ring-2 ring-primary/40' : ''}`}>
              <CardContent className="p-4 text-center">
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Conservative</p>
                <p className="text-xl font-bold font-serif text-foreground mt-1">{fmt(selectedProjection?.conservative)}</p>
                <p className="text-xs text-muted-foreground mt-1">{assumptions?.conservative_return ?? 0}% annual return</p>
              </CardContent>
            </Card>
            <Card className={`shadow-sm transition-shadow ${projMode === 'balanced' ? 'ring-2 ring-primary/40' : ''}`}>
              <CardContent className="p-4 text-center">
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Balanced</p>
                <p className="text-xl font-bold font-serif text-foreground mt-1">{fmt(selectedProjection?.balanced)}</p>
                <p className="text-xs text-muted-foreground mt-1">{assumptions?.balanced_return ?? 0}% annual return</p>
              </CardContent>
            </Card>
            <Card className={`shadow-sm transition-shadow ${projMode === 'aggressive' ? 'ring-2 ring-primary/40' : ''}`}>
              <CardContent className="p-4 text-center">
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Aggressive</p>
                <p className="text-xl font-bold font-serif text-foreground mt-1">{fmt(selectedProjection?.aggressive)}</p>
                <p className="text-xs text-muted-foreground mt-1">{assumptions?.aggressive_return ?? 0}% annual return</p>
              </CardContent>
            </Card>
          </div>

          {/* Area chart */}
          {filteredProjData.length > 0 && (
            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-serif">Projected Growth Over Time</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={340}>
                  <AreaChart data={filteredProjData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorConservative" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={CHART_COLORS[2]} stopOpacity={0.3} />
                        <stop offset="95%" stopColor={CHART_COLORS[2]} stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="colorBalanced" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={CHART_COLORS[1]} stopOpacity={0.3} />
                        <stop offset="95%" stopColor={CHART_COLORS[1]} stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="colorAggressive" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={CHART_COLORS[4]} stopOpacity={0.3} />
                        <stop offset="95%" stopColor={CHART_COLORS[4]} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="year" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                    <YAxis tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" tickFormatter={(v) => fmtCompact(v)} />
                    <RechartsTooltip formatter={(v: number) => fmt(v)} contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Area type="monotone" dataKey="conservative" name="Conservative" stroke={CHART_COLORS[2]} fill="url(#colorConservative)" strokeWidth={2} />
                    <Area type="monotone" dataKey="balanced" name="Balanced" stroke={CHART_COLORS[1]} fill="url(#colorBalanced)" strokeWidth={2} />
                    <Area type="monotone" dataKey="aggressive" name="Aggressive" stroke={CHART_COLORS[4]} fill="url(#colorAggressive)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}

          {/* Year-by-year breakdown table */}
          {Array.isArray(effectiveAnalysis?.yearly_breakdown) && effectiveAnalysis.yearly_breakdown.length > 0 && (
            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-serif">Year-by-Year Breakdown</CardTitle>
                <CardDescription>Nominal and inflation-adjusted (real) values</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">Year</TableHead>
                        <TableHead className="text-xs text-right">Conservative</TableHead>
                        <TableHead className="text-xs text-right">Cons. (Real)</TableHead>
                        <TableHead className="text-xs text-right">Balanced</TableHead>
                        <TableHead className="text-xs text-right">Bal. (Real)</TableHead>
                        <TableHead className="text-xs text-right">Aggressive</TableHead>
                        <TableHead className="text-xs text-right">Agg. (Real)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {effectiveAnalysis.yearly_breakdown.map((row, i) => (
                        <TableRow key={i}>
                          <TableCell className="text-sm font-medium">{row?.year ?? ''}</TableCell>
                          <TableCell className="text-sm text-right">{fmt(row?.conservative_nominal)}</TableCell>
                          <TableCell className="text-sm text-right text-muted-foreground">{fmt(row?.conservative_real)}</TableCell>
                          <TableCell className="text-sm text-right">{fmt(row?.balanced_nominal)}</TableCell>
                          <TableCell className="text-sm text-right text-muted-foreground">{fmt(row?.balanced_real)}</TableCell>
                          <TableCell className="text-sm text-right">{fmt(row?.aggressive_nominal)}</TableCell>
                          <TableCell className="text-sm text-right text-muted-foreground">{fmt(row?.aggressive_real)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Assumptions card */}
          {assumptions && (
            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-serif">Assumptions</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
                  <div><span className="text-muted-foreground">Inflation Rate:</span> <span className="font-medium text-foreground">{assumptions.inflation_rate ?? 0}%</span></div>
                  <div><span className="text-muted-foreground">Conservative Return:</span> <span className="font-medium text-foreground">{assumptions.conservative_return ?? 0}%</span></div>
                  <div><span className="text-muted-foreground">Balanced Return:</span> <span className="font-medium text-foreground">{assumptions.balanced_return ?? 0}%</span></div>
                  <div><span className="text-muted-foreground">Aggressive Return:</span> <span className="font-medium text-foreground">{assumptions.aggressive_return ?? 0}%</span></div>
                  <div><span className="text-muted-foreground">Monthly Contribution:</span> <span className="font-medium text-foreground">{fmt(assumptions.monthly_contribution)}</span></div>
                  <div><span className="text-muted-foreground">Starting Savings:</span> <span className="font-medium text-foreground">{fmt(assumptions.current_savings)}</span></div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </ScrollArea>
    )
  }

  const renderInsights = () => {
    return (
      <ScrollArea className="h-full">
        <div className="p-6 space-y-6">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <h2 className="text-2xl font-bold font-serif text-foreground">AI Insights</h2>
            <Button onClick={handleGetInsights} disabled={isInsightLoading} className="bg-primary text-primary-foreground hover:bg-primary/90">
              <FiRefreshCw className={`w-4 h-4 mr-2 ${isInsightLoading ? 'animate-spin' : ''}`} />
              {isInsightLoading ? 'Generating...' : 'Get Insights'}
            </Button>
          </div>

          {insightError && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-center gap-3">
              <FiAlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
              <p className="text-sm text-red-800">{insightError}</p>
              <Button variant="outline" size="sm" onClick={handleGetInsights} className="ml-auto shrink-0">Retry</Button>
            </div>
          )}

          {isInsightLoading && (
            <div className="space-y-4">
              <Skeleton className="h-32 rounded-lg" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Skeleton className="h-24 rounded-lg" />
                <Skeleton className="h-24 rounded-lg" />
                <Skeleton className="h-24 rounded-lg" />
                <Skeleton className="h-24 rounded-lg" />
              </div>
            </div>
          )}

          {!isInsightLoading && !effectiveInsights && (
            <EmptyState icon={<FiMessageSquare className="w-8 h-8 text-muted-foreground" />} title="No Insights Yet" description="Click Get Insights to receive AI-powered analysis of your financial situation with actionable tips and trend explanations." />
          )}

          {!isInsightLoading && effectiveInsights && (
            <div className="space-y-6">
              {/* Weekly summary */}
              {effectiveInsights.weekly_summary && (
                <Card className="shadow-sm">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base font-serif">Weekly Summary</CardTitle>
                    {effectiveInsights.generated_at && <CardDescription>Generated: {new Date(effectiveInsights.generated_at).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</CardDescription>}
                  </CardHeader>
                  <CardContent>{renderMarkdown(effectiveInsights.weekly_summary)}</CardContent>
                </Card>
              )}

              {/* Alerts */}
              {Array.isArray(effectiveInsights.alerts) && effectiveInsights.alerts.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">Alerts</h3>
                  {effectiveInsights.alerts.map((alert, i) => (
                    <Card key={i} className={`shadow-sm border-l-4 ${(alert?.severity ?? '').toLowerCase() === 'high' ? 'border-l-red-500' : (alert?.severity ?? '').toLowerCase() === 'medium' ? 'border-l-yellow-500' : 'border-l-blue-500'}`}>
                      <CardContent className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <FiAlertTriangle className={`w-5 h-5 mt-0.5 shrink-0 ${(alert?.severity ?? '').toLowerCase() === 'high' ? 'text-red-600' : (alert?.severity ?? '').toLowerCase() === 'medium' ? 'text-yellow-600' : 'text-blue-600'}`} />
                            <div>
                              <p className="text-sm font-semibold text-foreground">{alert?.alert_title ?? ''}</p>
                              <p className="text-sm text-muted-foreground mt-1">{alert?.alert_message ?? ''}</p>
                            </div>
                          </div>
                          <SeverityBadge severity={alert?.severity ?? ''} />
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}

              {/* Trend explanations */}
              {Array.isArray(effectiveInsights.trend_explanations) && effectiveInsights.trend_explanations.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">Trends</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {effectiveInsights.trend_explanations.map((trend, i) => (
                      <Card key={i} className="shadow-sm hover:shadow-md transition-shadow duration-300">
                        <CardContent className="p-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <p className="text-sm font-semibold text-foreground">{trend?.trend_title ?? ''}</p>
                            <TrendBadge type={trend?.trend_type ?? ''} />
                          </div>
                          <p className="text-sm text-muted-foreground">{trend?.explanation ?? ''}</p>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              )}

              {/* Motivational message */}
              {effectiveInsights.motivational_message && (
                <Card className="shadow-sm bg-primary/5 border-primary/20">
                  <CardContent className="p-5">
                    <div className="flex items-start gap-3">
                      <FiStar className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold text-foreground mb-1">Motivation</p>
                        <p className="text-sm text-foreground">{effectiveInsights.motivational_message}</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Actionable tips */}
              {Array.isArray(effectiveInsights.actionable_tips) && effectiveInsights.actionable_tips.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">Actionable Tips</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {effectiveInsights.actionable_tips.map((tip, i) => (
                      <Card key={i} className="shadow-sm hover:shadow-md transition-shadow duration-300">
                        <CardContent className="p-4 space-y-2">
                          <div className="flex items-center gap-2">
                            <FiZap className="w-4 h-4 text-primary shrink-0" />
                            <p className="text-sm font-semibold text-foreground">{tip?.tip_title ?? ''}</p>
                          </div>
                          <p className="text-sm text-muted-foreground">{tip?.tip_description ?? ''}</p>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </ScrollArea>
    )
  }

  const renderSchedule = () => {
    return (
      <ScrollArea className="h-full">
        <div className="p-6 space-y-6">
          <h2 className="text-2xl font-bold font-serif text-foreground">Insight Schedule</h2>

          {scheduleError && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-center gap-3">
              <FiAlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
              <p className="text-sm text-red-800">{scheduleError}</p>
              <Button variant="outline" size="sm" onClick={fetchScheduleData} className="ml-auto shrink-0">Retry</Button>
            </div>
          )}

          {scheduleLoading && !scheduleData && (
            <div className="space-y-4">
              <Skeleton className="h-40 rounded-lg" />
              <Skeleton className="h-64 rounded-lg" />
            </div>
          )}

          {scheduleData && (
            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between flex-wrap gap-4">
                  <div>
                    <CardTitle className="text-base font-serif">AI Insight Engine Schedule</CardTitle>
                    <CardDescription className="mt-1">Automated financial insights delivery</CardDescription>
                  </div>
                  <Badge className={scheduleData.is_active ? 'bg-green-100 text-green-800 border-green-200 hover:bg-green-100' : 'bg-gray-100 text-gray-700 border-gray-200 hover:bg-gray-100'}>
                    {scheduleData.is_active ? 'Active' : 'Paused'}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                  <div className="space-y-3">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Schedule:</span>
                      <span className="font-medium text-foreground">{scheduleData.cron_expression ? cronToHuman(scheduleData.cron_expression) : 'Not set'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Cron Expression:</span>
                      <code className="text-xs bg-muted px-2 py-1 rounded font-mono">{scheduleData.cron_expression ?? ''}</code>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Timezone:</span>
                      <span className="font-medium text-foreground">{scheduleData.timezone ?? 'UTC'}</span>
                    </div>
                  </div>
                  <div className="space-y-3">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Next Run:</span>
                      <span className="font-medium text-foreground">{scheduleData.next_run_time ? new Date(scheduleData.next_run_time).toLocaleString() : 'N/A'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Last Run:</span>
                      <span className="font-medium text-foreground">{scheduleData.last_run_at ? new Date(scheduleData.last_run_at).toLocaleString() : 'Never'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Last Run Status:</span>
                      {scheduleData.last_run_success === null ? (
                        <span className="text-muted-foreground">N/A</span>
                      ) : scheduleData.last_run_success ? (
                        <Badge className="bg-green-100 text-green-800 border-green-200 hover:bg-green-100"><FiCheck className="w-3 h-3 mr-1" />Success</Badge>
                      ) : (
                        <Badge className="bg-red-100 text-red-800 border-red-200 hover:bg-red-100">Failed</Badge>
                      )}
                    </div>
                  </div>
                </div>

                <Separator />

                <div className="flex items-center gap-3 flex-wrap">
                  <Button variant="outline" size="sm" onClick={handleToggleSchedule} disabled={scheduleLoading}>
                    {scheduleData.is_active ? <><FiPause className="w-4 h-4 mr-1" />Pause</> : <><FiPlay className="w-4 h-4 mr-1" />Resume</>}
                  </Button>
                  <Button variant="outline" size="sm" onClick={handleTriggerNow} disabled={scheduleLoading}>
                    <FiZap className="w-4 h-4 mr-1" />Run Now
                  </Button>
                  <Button variant="outline" size="sm" onClick={fetchScheduleData} disabled={scheduleLoading}>
                    <FiRefreshCw className={`w-4 h-4 mr-1 ${scheduleLoading ? 'animate-spin' : ''}`} />Refresh
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Execution Logs */}
          <Card className="shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-serif">Execution History</CardTitle>
              <CardDescription>Recent schedule execution logs</CardDescription>
            </CardHeader>
            <CardContent>
              {scheduleLogs.length > 0 ? (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">Time</TableHead>
                        <TableHead className="text-xs">Status</TableHead>
                        <TableHead className="text-xs">Attempt</TableHead>
                        <TableHead className="text-xs">Response</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {scheduleLogs.map((log, i) => (
                        <TableRow key={i}>
                          <TableCell className="text-xs">{log?.executed_at ? new Date(log.executed_at).toLocaleString() : ''}</TableCell>
                          <TableCell>
                            {log?.success ? (
                              <Badge className="bg-green-100 text-green-800 border-green-200 hover:bg-green-100 text-xs"><FiCheck className="w-3 h-3 mr-1" />OK</Badge>
                            ) : (
                              <Badge className="bg-red-100 text-red-800 border-red-200 hover:bg-red-100 text-xs">Failed</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-xs">{log?.attempt ?? 0}/{log?.max_attempts ?? 0}</TableCell>
                          <TableCell className="text-xs max-w-xs truncate">{log?.error_message ?? (log?.response_status ? `Status ${log.response_status}` : 'OK')}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-6">No execution logs found.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </ScrollArea>
    )
  }

  const renderContent = () => {
    switch (activeScreen) {
      case 'dashboard': return renderDashboard()
      case 'profile': return renderProfile()
      case 'goals': return renderGoals()
      case 'projections': return renderProjections()
      case 'insights': return renderInsights()
      case 'schedule': return renderSchedule()
      default: return renderDashboard()
    }
  }

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      {/* Sidebar */}
      <aside className={`${sidebarCollapsed ? 'w-16' : 'w-64'} bg-card border-r border-border flex flex-col transition-all duration-300 shrink-0`}>
        {/* Brand */}
        <div className="p-4 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center shrink-0">
              <FiTrendingUp className="w-4 h-4 text-primary-foreground" />
            </div>
            {!sidebarCollapsed && (
              <div>
                <h1 className="font-bold font-serif text-foreground text-lg leading-tight">WealthPilot</h1>
                <p className="text-xs text-muted-foreground">Financial Dashboard</p>
              </div>
            )}
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 py-3 overflow-y-auto">
          {navItems.map(item => (
            <button key={item.id} onClick={() => setActiveScreen(item.id)} className={`w-full flex items-center gap-3 px-4 py-3 text-sm transition-colors ${activeScreen === item.id ? 'bg-primary/10 text-primary font-medium border-r-2 border-primary' : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'}`}>
              <span className="shrink-0">{item.icon}</span>
              {!sidebarCollapsed && <span>{item.label}</span>}
            </button>
          ))}
        </nav>

        {/* Discipline score at bottom */}
        {effectiveAnalysis && !sidebarCollapsed && (
          <div className="p-4 border-t border-border">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                <span className="text-xs font-bold text-primary">{effectiveAnalysis.discipline_score ?? 0}</span>
              </div>
              <div>
                <p className="text-xs font-medium text-foreground">Discipline</p>
                <p className="text-xs text-muted-foreground">Score</p>
              </div>
            </div>
          </div>
        )}

        {/* Collapse toggle */}
        <div className="p-2 border-t border-border">
          <button onClick={() => setSidebarCollapsed(prev => !prev)} className="w-full flex items-center justify-center py-2 text-muted-foreground hover:text-foreground transition-colors rounded-lg hover:bg-muted/50">
            {sidebarCollapsed ? <FiChevronRight className="w-4 h-4" /> : <FiChevronLeft className="w-4 h-4" />}
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Top bar */}
        <header className="h-14 border-b border-border bg-card px-6 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-medium text-foreground capitalize">{activeScreen === 'profile' ? 'Financial Profile' : activeScreen}</h2>
            {activeAgentId && (
              <Badge variant="secondary" className="animate-pulse text-xs">
                <FiActivity className="w-3 h-3 mr-1" />
                {activeAgentId === MANAGER_AGENT_ID ? 'Analyzing...' : 'Generating Insights...'}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-3">
            <Label htmlFor="sample-toggle" className="text-xs text-muted-foreground cursor-pointer">Sample Data</Label>
            <Switch id="sample-toggle" checked={sampleData} onCheckedChange={setSampleData} />
          </div>
        </header>

        {/* Content area */}
        <div className="flex-1 overflow-y-auto">
          {renderContent()}
        </div>

        {/* Agent info footer */}
        <footer className="border-t border-border bg-card px-6 py-2 shrink-0">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5">
                <div className={`w-2 h-2 rounded-full ${activeAgentId === MANAGER_AGENT_ID ? 'bg-green-500 animate-pulse' : 'bg-gray-300'}`} />
                <span>Financial Analysis Coordinator</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className={`w-2 h-2 rounded-full ${activeAgentId === INSIGHT_AGENT_ID ? 'bg-green-500 animate-pulse' : 'bg-gray-300'}`} />
                <span>AI Insight Engine</span>
              </div>
            </div>
            <span className="text-muted-foreground">WealthPilot v1.0</span>
          </div>
        </footer>
      </main>
    </div>
  )
}
