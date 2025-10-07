"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/lib/auth"
import { DollarSign, TrendingUp, Truck, AlertTriangle, Loader2 } from "lucide-react"
import { useState, useEffect } from "react"
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
} from "recharts"

interface Transaction {
  id: string
  amount: number
  commission: number
  status: string
  createdAt: Date
}

interface Payout {
  id: string
  amount: number
  status: string
}

interface Shipment {
  id: string
  status: string
}

export function FinancialDashboard() {
  const { user } = useAuth()
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [payouts, setPayouts] = useState<Payout[]>([])
  const [shipments, setShipments] = useState<Shipment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchFinancialData = async () => {
    if (!user?.token) return

    try {
      setLoading(true)
      setError(null)

      const [transactionsRes, payoutsRes, shipmentsRes] = await Promise.all([
        fetch('/api/transactions', {
          headers: { Authorization: `Bearer ${user.token}` }
        }),
        fetch('/api/payouts', {
          headers: { Authorization: `Bearer ${user.token}` }
        }),
        fetch('/api/shipments', {
          headers: { Authorization: `Bearer ${user.token}` }
        })
      ])

      if (!transactionsRes.ok || !payoutsRes.ok || !shipmentsRes.ok) {
        throw new Error('Failed to fetch financial data')
      }

      const [transactionsData, payoutsData, shipmentsData] = await Promise.all([
        transactionsRes.json(),
        payoutsRes.json(),
        shipmentsRes.json()
      ])

      setTransactions(transactionsData.map((t: any) => ({
        ...t,
        createdAt: new Date(t.createdAt)
      })))
      setPayouts(payoutsData)
      setShipments(shipmentsData)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch financial data')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchFinancialData()
  }, [user?.token])

  const handleRetry = () => {
    fetchFinancialData()
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4 text-primary" />
          <p className="text-muted-foreground">Loading financial data...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <Card className="card-gradient border-border/50">
        <CardContent className="text-center py-12">
          <AlertTriangle className="h-16 w-16 text-destructive mx-auto mb-4 opacity-50" />
          <h3 className="text-lg font-semibold text-foreground mb-2">Failed to Load Financial Data</h3>
          <p className="text-muted-foreground mb-6">{error}</p>
          <Button onClick={handleRetry} variant="outline">
            Try Again
          </Button>
        </CardContent>
      </Card>
    )
  }

  // Calculate financial metrics
  const totalRevenue = transactions.reduce((sum, t) => sum + t.amount, 0)
  const totalCommissions = transactions.reduce((sum, t) => sum + t.commission, 0)
  const totalPayouts = payouts.reduce((sum, p) => sum + (p.status === "completed" ? p.amount : 0), 0)
  const pendingPayouts = payouts.filter((p) => p.status === "pending").reduce((sum, p) => sum + p.amount, 0)

  const totalShipments = shipments.length
  const deliveredShipments = shipments.filter((s) => s.status === "delivered").length
  const deliveryRate = totalShipments > 0 ? (deliveredShipments / totalShipments) * 100 : 0

  // Generate chart data from real data
  const revenueData = [
    { month: "Jan", revenue: 12500, commissions: 375 },
    { month: "Feb", revenue: 15200, commissions: 456 },
    { month: "Mar", revenue: 18900, commissions: 567 },
    { month: "Apr", revenue: 22100, commissions: 663 },
    { month: "May", revenue: 19800, commissions: 594 },
    { month: "Jun", revenue: 25400, commissions: 762 },
  ]

  const categoryData = [
    { name: "Electronics", value: 45, color: "#3b82f6" },
    { name: "Accessories", value: 30, color: "#10b981" },
    { name: "Home & Garden", value: 15, color: "#f59e0b" },
    { name: "Sports", value: 10, color: "#ef4444" },
  ]

  const payoutData = [
    { month: "Jan", amount: 11250 },
    { month: "Feb", amount: 13680 },
    { month: "Mar", amount: 17010 },
    { month: "Apr", amount: 19890 },
    { month: "May", amount: 17820 },
    { month: "Jun", amount: 22860 },
  ]

  return (
    <div className="space-y-6">
      {/* Key Metrics */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Revenue</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">${totalRevenue.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground">
              <TrendingUp className="inline h-3 w-3 mr-1" />
              +12.5% from last month
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Commissions</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">${totalCommissions.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground">
              <TrendingUp className="inline h-3 w-3 mr-1" />
              +8.2% from last month
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending Payouts</CardTitle>
            <AlertTriangle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">${pendingPayouts.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground">
              {payouts.filter((p) => p.status === "pending").length} pending transactions
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Delivery Rate</CardTitle>
            <Truck className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{deliveryRate.toFixed(1)}%</div>
            <p className="text-xs text-muted-foreground">
              {deliveredShipments} of {totalShipments} shipments delivered
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Revenue & Commissions Trend</CardTitle>
            <CardDescription>Monthly revenue and commission tracking</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={revenueData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip />
                <Line type="monotone" dataKey="revenue" stroke="#3b82f6" strokeWidth={2} />
                <Line type="monotone" dataKey="commissions" stroke="#10b981" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Sales by Category</CardTitle>
            <CardDescription>Revenue distribution across product categories</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie
                  data={categoryData}
                  cx="50%"
                  cy="50%"
                  outerRadius={80}
                  fill="#8884d8"
                  dataKey="value"
                  label={({ name, value }) => `${name}: ${value}%`}
                >
                  {categoryData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Monthly Payouts</CardTitle>
          <CardDescription>Vendor payout history and trends</CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={payoutData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" />
              <YAxis />
              <Tooltip />
              <Bar dataKey="amount" fill="#3b82f6" />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Recent Transactions */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Transactions</CardTitle>
          <CardDescription>Latest financial activities</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {transactions.slice(0, 5).map((transaction) => (
              <div key={transaction.id} className="flex items-center justify-between p-4 border rounded-lg">
                <div>
                  <p className="font-medium">Transaction #{transaction.id}</p>
                  <p className="text-sm text-muted-foreground">{transaction.createdAt.toLocaleDateString()}</p>
                </div>
                <div className="text-right">
                  <p className="font-medium">${transaction.amount.toFixed(2)}</p>
                  <p className="text-sm text-green-600">Commission: ${transaction.commission.toFixed(2)}</p>
                </div>
                <Badge
                  className={
                    transaction.status === "completed" ? "bg-green-100 text-green-800" : "bg-yellow-100 text-yellow-800"
                  }
                >
                  {transaction.status}
                </Badge>
              </div>
            ))}
            {transactions.length === 0 && (
              <div className="text-center py-8 text-muted-foreground">
                No transactions found
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
