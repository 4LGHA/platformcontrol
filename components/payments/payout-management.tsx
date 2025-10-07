"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/lib/auth"
import { Calendar, DollarSign, Loader2, AlertCircle } from "lucide-react"

interface Payout {
  id: string
  vendorId: string
  amount: number
  status: "pending" | "processing" | "completed" | "failed"
  method: "stripe" | "bank_transfer" | "paypal"
  stripeTransferId?: string
  processedAt?: string
  failureReason?: string
  createdAt: string
  updatedAt: string
}

export function PayoutManagement() {
  const { user } = useAuth()
  const [payouts, setPayouts] = useState<Payout[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchPayouts = async () => {
    if (!user?.token) return

    try {
      setLoading(true)
      setError(null)

      const response = await fetch(`/api/payouts?vendorId=${user.id}`, {
        headers: {
          'Authorization': `Bearer ${user.token}`
        }
      })

      if (!response.ok) {
        throw new Error('Failed to fetch payouts')
      }

      const data = await response.json()
      setPayouts(data)
    } catch (error) {
      console.error('Error fetching payouts:', error)
      setError('Failed to load payouts')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchPayouts()
  }, [user?.id, user?.token])

  const getStatusColor = (status: string) => {
    switch (status) {
      case "completed":
        return "bg-green-100 text-green-800"
      case "processing":
        return "bg-blue-100 text-blue-800"
      case "pending":
        return "bg-yellow-100 text-yellow-800"
      case "failed":
        return "bg-red-100 text-red-800"
      default:
        return "bg-gray-100 text-gray-800"
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] space-y-4">
        <AlertCircle className="h-12 w-12 text-red-500" />
        <div className="text-center">
          <h3 className="text-lg font-semibold">Error loading payouts</h3>
          <p className="text-gray-600">{error}</p>
          <Button onClick={fetchPayouts} className="mt-4">
            Try Again
          </Button>
        </div>
      </div>
    )
  }

  const totalEarnings = payouts.reduce((sum, payout) => sum + payout.amount, 0)
  const pendingPayouts = payouts.filter((p) => p.status === "pending")
  const pendingAmount = pendingPayouts.reduce((sum, payout) => sum + payout.amount, 0)

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Earnings</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">${totalEarnings.toFixed(2)}</div>
            <p className="text-xs text-muted-foreground">All time earnings</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending Payouts</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">${pendingAmount.toFixed(2)}</div>
            <p className="text-xs text-muted-foreground">{pendingPayouts.length} pending payouts</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Payout History</CardTitle>
          <CardDescription>Your payout schedule and history</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {payouts.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">No payouts yet</p>
            ) : (
              payouts.map((payout) => (
                <div key={payout.id} className="flex items-center justify-between p-4 border rounded-lg">
                  <div>
                    <p className="font-medium">${payout.amount.toFixed(2)}</p>
                    <p className="text-sm text-muted-foreground">
                      Created: {new Date(payout.createdAt).toLocaleDateString()}
                      {payout.processedAt && <span> • Processed: {new Date(payout.processedAt).toLocaleDateString()}</span>}
                    </p>
                    {payout.failureReason && (
                      <p className="text-sm text-red-600">Reason: {payout.failureReason}</p>
                    )}
                  </div>
                  <Badge className={getStatusColor(payout.status)}>{payout.status}</Badge>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
