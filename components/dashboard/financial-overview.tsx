"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { useAuth } from "@/lib/auth"
import { toast } from "@/hooks/use-toast"
import { 
  DollarSign, 
  TrendingUp, 
  TrendingDown, 
  Users, 
  ShoppingCart, 
  CreditCard, 
  RefreshCw,
  AlertTriangle,
  CheckCircle,
  Clock,
  Target,
  Loader2,
  ArrowUpRight,
  ArrowDownRight,
  Calendar
} from "lucide-react"

interface FinancialSummary {
  totalRevenue: number
  monthlyRevenue: number
  revenueGrowth: number
  profit: number
  profitMargin: number
  expenses: number
  cashFlow: number
  outstandingInvoices: number
  overdueInvoices: number
  totalCustomers: number
  activeSubscriptions: number
  churnRate: number
  averageOrderValue: number
  conversionRate: number
}

interface RevenueGoal {
  target: number
  current: number
  percentage: number
  timeRemaining: string
}

interface Alert {
  id: string
  type: "warning" | "error" | "info"
  title: string
  message: string
  timestamp: string
}

interface QuickStat {
  label: string
  value: string
  change: number
  trend: "up" | "down" | "neutral"
  icon: React.ReactNode
}

export function FinancialOverview() {
  const { user } = useAuth()
  const [summary, setSummary] = useState<FinancialSummary>({
    totalRevenue: 0,
    monthlyRevenue: 0,
    revenueGrowth: 0,
    profit: 0,
    profitMargin: 0,
    expenses: 0,
    cashFlow: 0,
    outstandingInvoices: 0,
    overdueInvoices: 0,
    totalCustomers: 0,
    activeSubscriptions: 0,
    churnRate: 0,
    averageOrderValue: 0,
    conversionRate: 0
  })
  const [revenueGoal, setRevenueGoal] = useState<RevenueGoal>({
    target: 0,
    current: 0,
    percentage: 0,
    timeRemaining: ""
  })
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    fetchFinancialData()
  }, [user?.token])

  const fetchFinancialData = async () => {
    if (!user?.token) return

    try {
      setLoading(true)
      const response = await fetch("/api/analytics/financial-overview", {
        headers: {
          'Authorization': `Bearer ${user.token}`
        }
      })

      if (response.ok) {
        const data = await response.json()
        setSummary(data.summary || summary)
        setRevenueGoal(data.revenueGoal || revenueGoal)
        setAlerts(data.alerts || [])
      } else {
        throw new Error("Failed to fetch financial data")
      }
    } catch (error) {
      console.error("Error fetching financial data:", error)
      toast({
        title: "Error",
        description: "Failed to load financial overview",
        variant: "destructive"
      })
    } finally {
      setLoading(false)
    }
  }

  const handleRefresh = async () => {
    setRefreshing(true)
    await fetchFinancialData()
    setRefreshing(false)
    toast({
      title: "Success",
      description: "Financial data refreshed"
    })
  }

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD'
    }).format(amount)
  }

  const formatPercentage = (value: number) => {
    return `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`
  }

  const getAlertIcon = (type: string) => {
    switch (type) {
      case "error":
        return <AlertTriangle className="h-4 w-4 text-red-500" />
      case "warning":
        return <AlertTriangle className="h-4 w-4 text-yellow-500" />
      case "info":
        return <CheckCircle className="h-4 w-4 text-blue-500" />
      default:
        return <Clock className="h-4 w-4 text-gray-500" />
    }
  }

  const quickStats: QuickStat[] = [
    {
      label: "Monthly Revenue",
      value: formatCurrency(summary.monthlyRevenue),
      change: summary.revenueGrowth,
      trend: summary.revenueGrowth >= 0 ? "up" : "down",
      icon: <DollarSign className="h-4 w-4" />
    },
    {
      label: "Active Customers",
      value: summary.totalCustomers.toString(),
      change: 5.2, // This would come from API
      trend: "up",
      icon: <Users className="h-4 w-4" />
    },
    {
      label: "Conversion Rate",
      value: `${summary.conversionRate.toFixed(1)}%`,
      change: 2.1, // This would come from API
      trend: "up",
      icon: <Target className="h-4 w-4" />
    },
    {
      label: "Avg Order Value",
      value: formatCurrency(summary.averageOrderValue),
      change: -1.5, // This would come from API
      trend: "down",
      icon: <ShoppingCart className="h-4 w-4" />
    }
  ]

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Financial Overview</h1>
          <p className="text-muted-foreground">Monitor your business financial health</p>
        </div>
        <Button onClick={handleRefresh} disabled={refreshing}>
          <RefreshCw className={`mr-2 h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Alerts */}
      {alerts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5" />
              Financial Alerts
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {alerts.map((alert) => (
                <div key={alert.id} className="flex items-start gap-3 p-3 border rounded-lg">
                  {getAlertIcon(alert.type)}
                  <div className="flex-1">
                    <h4 className="font-medium">{alert.title}</h4>
                    <p className="text-sm text-muted-foreground">{alert.message}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {new Date(alert.timestamp).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Quick Stats */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {quickStats.map((stat, index) => (
          <Card key={index}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">{stat.label}</CardTitle>
              {stat.icon}
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stat.value}</div>
              <div className="flex items-center text-xs text-muted-foreground">
                {stat.trend === "up" ? (
                  <ArrowUpRight className="mr-1 h-3 w-3 text-green-500" />
                ) : stat.trend === "down" ? (
                  <ArrowDownRight className="mr-1 h-3 w-3 text-red-500" />
                ) : null}
                <span className={
                  stat.trend === "up" ? 'text-green-500' : 
                  stat.trend === "down" ? 'text-red-500' : 
                  'text-gray-500'
                }>
                  {formatPercentage(stat.change)}
                </span>
                <span className="ml-1">from last month</span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Main Financial Metrics */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {/* Revenue & Profit */}
        <Card>
          <CardHeader>
            <CardTitle>Revenue & Profit</CardTitle>
            <CardDescription>Current financial performance</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Total Revenue</span>
                <span className="text-lg font-bold">{formatCurrency(summary.totalRevenue)}</span>
              </div>
              <div className="flex items-center justify-between mt-2">
                <span className="text-sm text-muted-foreground">Monthly Revenue</span>
                <span className="font-medium">{formatCurrency(summary.monthlyRevenue)}</span>
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Profit</span>
                <span className="text-lg font-bold text-green-600">{formatCurrency(summary.profit)}</span>
              </div>
              <div className="flex items-center justify-between mt-2">
                <span className="text-sm text-muted-foreground">Profit Margin</span>
                <Badge variant="secondary">{summary.profitMargin.toFixed(1)}%</Badge>
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Expenses</span>
                <span className="text-lg font-bold text-red-600">{formatCurrency(summary.expenses)}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Cash Flow */}
        <Card>
          <CardHeader>
            <CardTitle>Cash Flow</CardTitle>
            <CardDescription>Money in and out of business</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Net Cash Flow</span>
                <span className={`text-lg font-bold ${summary.cashFlow >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {formatCurrency(summary.cashFlow)}
                </span>
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Outstanding Invoices</span>
                <span className="font-medium">{formatCurrency(summary.outstandingInvoices)}</span>
              </div>
              <div className="flex items-center justify-between mt-2">
                <span className="text-sm text-muted-foreground">Overdue</span>
                <span className="text-red-600 font-medium">{formatCurrency(summary.overdueInvoices)}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Revenue Goal */}
        <Card>
          <CardHeader>
            <CardTitle>Monthly Revenue Goal</CardTitle>
            <CardDescription>Progress towards target</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium">Progress</span>
                <span className="text-sm text-muted-foreground">{revenueGoal.percentage.toFixed(1)}%</span>
              </div>
              <Progress value={revenueGoal.percentage} className="h-2" />
            </div>
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Current</span>
                <span className="font-medium">{formatCurrency(revenueGoal.current)}</span>
              </div>
              <div className="flex items-center justify-between mt-1">
                <span className="text-sm text-muted-foreground">Target</span>
                <span className="font-medium">{formatCurrency(revenueGoal.target)}</span>
              </div>
            </div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Calendar className="h-4 w-4" />
              <span>{revenueGoal.timeRemaining} remaining</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Customer & Subscription Metrics */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Customer Metrics</CardTitle>
            <CardDescription>Customer acquisition and retention</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-muted-foreground">Total Customers</p>
                <p className="text-2xl font-bold">{summary.totalCustomers}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Conversion Rate</p>
                <p className="text-2xl font-bold">{summary.conversionRate.toFixed(1)}%</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-muted-foreground">Avg Order Value</p>
                <p className="text-lg font-semibold">{formatCurrency(summary.averageOrderValue)}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Churn Rate</p>
                <p className="text-lg font-semibold">{summary.churnRate.toFixed(1)}%</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Subscription Health</CardTitle>
            <CardDescription>Recurring revenue metrics</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Active Subscriptions</span>
                <span className="text-2xl font-bold">{summary.activeSubscriptions}</span>
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Monthly Churn</span>
                <Badge variant={summary.churnRate > 5 ? "destructive" : "secondary"}>
                  {summary.churnRate.toFixed(1)}%
                </Badge>
              </div>
            </div>
            <div className="pt-2">
              <p className="text-xs text-muted-foreground">
                Churn rate is {summary.churnRate > 5 ? 'above' : 'within'} industry average (5%)
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}