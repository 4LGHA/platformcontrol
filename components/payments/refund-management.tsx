"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, DialogClose } from "@/components/ui/alert-dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useAuth } from "@/lib/auth"
import { toast } from "@/hooks/use-toast"
import { RefreshCw, DollarSign, AlertCircle, CheckCircle, XCircle, Clock, Search, Filter, Loader2, Eye } from "lucide-react"

interface Refund {
  id: string
  orderId: string
  orderNumber: string
  customerId: string
  customerName: string
  customerEmail: string
  amount: number
  reason: string
  status: "pending" | "approved" | "rejected" | "processing" | "completed" | "failed"
  requestedAt: string
  processedAt?: string
  processedBy?: string
  refundMethod: "original_payment" | "store_credit" | "bank_transfer"
  stripeRefundId?: string
  notes?: string
  attachments?: string[]
}

interface RefundStats {
  total: number
  pending: number
  approved: number
  rejected: number
  totalAmount: number
  pendingAmount: number
}

export function RefundManagement() {
  const { user } = useAuth()
  const [refunds, setRefunds] = useState<Refund[]>([])
  const [stats, setStats] = useState<RefundStats>({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    totalAmount: 0,
    pendingAmount: 0
  })
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [selectedRefund, setSelectedRefund] = useState<Refund | null>(null)
  const [showDetailsDialog, setShowDetailsDialog] = useState(false)
  const [filters, setFilters] = useState({
    status: "",
    search: "",
    dateFrom: "",
    dateTo: ""
  })
  const [processForm, setProcessForm] = useState({
    action: "",
    notes: "",
    refundMethod: "original_payment"
  })

  useEffect(() => {
    fetchRefunds()
  }, [user?.token, filters])

  const fetchRefunds = async () => {
    if (!user?.token) return

    try {
      setLoading(true)
      const params = new URLSearchParams()
      if (filters.status) params.append('status', filters.status)
      if (filters.search) params.append('search', filters.search)
      if (filters.dateFrom) params.append('dateFrom', filters.dateFrom)
      if (filters.dateTo) params.append('dateTo', filters.dateTo)

      const response = await fetch(`/api/payments/refunds?${params.toString()}`, {
        headers: {
          'Authorization': `Bearer ${user.token}`
        }
      })

      if (response.ok) {
        const data = await response.json()
        setRefunds(data.refunds || [])
        setStats(data.stats || stats)
      } else {
        throw new Error("Failed to fetch refunds")
      }
    } catch (error) {
      console.error("Error fetching refunds:", error)
      toast({
        title: "Error",
        description: "Failed to load refunds",
        variant: "destructive"
      })
    } finally {
      setLoading(false)
    }
  }

  const handleProcessRefund = async (refundId: string, action: "approve" | "reject") => {
    if (!user?.token) return

    setActionLoading(refundId)
    try {
      const response = await fetch(`/api/payments/refunds/${refundId}/process`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          'Authorization': `Bearer ${user.token}`
        },
        body: JSON.stringify({
          action,
          notes: processForm.notes,
          refundMethod: action === "approve" ? processForm.refundMethod : undefined
        })
      })

      if (response.ok) {
        const updatedRefund = await response.json()
        setRefunds(prev => prev.map(refund => 
          refund.id === refundId ? updatedRefund : refund
        ))
        
        // Update stats
        setStats(prev => ({
          ...prev,
          pending: prev.pending - 1,
          [action === "approve" ? "approved" : "rejected"]: prev[action === "approve" ? "approved" : "rejected"] + 1,
          pendingAmount: prev.pendingAmount - (refunds.find(r => r.id === refundId)?.amount || 0)
        }))

        setProcessForm({ action: "", notes: "", refundMethod: "original_payment" })
        toast({
          title: "Success",
          description: `Refund ${action}d successfully`
        })
      } else {
        throw new Error(`Failed to ${action} refund`)
      }
    } catch (error) {
      console.error(`Error ${action}ing refund:`, error)
      toast({
        title: "Error",
        description: `Failed to ${action} refund`,
        variant: "destructive"
      })
    } finally {
      setActionLoading(null)
    }
  }

  const handleBulkAction = async (refundIds: string[], action: "approve" | "reject") => {
    if (!user?.token) return

    setActionLoading("bulk")
    try {
      const response = await fetch("/api/payments/refunds/bulk", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          'Authorization': `Bearer ${user.token}`
        },
        body: JSON.stringify({
          refundIds,
          action,
          notes: processForm.notes
        })
      })

      if (response.ok) {
        await fetchRefunds() // Refresh the list
        toast({
          title: "Success",
          description: `${refundIds.length} refunds ${action}d successfully`
        })
      } else {
        throw new Error(`Failed to ${action} refunds`)
      }
    } catch (error) {
      console.error(`Error ${action}ing refunds:`, error)
      toast({
        title: "Error",
        description: `Failed to ${action} refunds`,
        variant: "destructive"
      })
    } finally {
      setActionLoading(null)
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case "completed":
        return "bg-green-100 text-green-800"
      case "approved":
        return "bg-blue-100 text-blue-800"
      case "pending":
        return "bg-yellow-100 text-yellow-800"
      case "rejected":
        return "bg-red-100 text-red-800"
      case "processing":
        return "bg-purple-100 text-purple-800"
      case "failed":
        return "bg-red-100 text-red-800"
      default:
        return "bg-gray-100 text-gray-800"
    }
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "completed":
        return <CheckCircle className="h-4 w-4" />
      case "approved":
        return <CheckCircle className="h-4 w-4" />
      case "pending":
        return <Clock className="h-4 w-4" />
      case "rejected":
        return <XCircle className="h-4 w-4" />
      case "processing":
        return <RefreshCw className="h-4 w-4 animate-spin" />
      case "failed":
        return <AlertCircle className="h-4 w-4" />
      default:
        return <Clock className="h-4 w-4" />
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Stats Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Refunds</CardTitle>
            <RefreshCw className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total}</div>
            <p className="text-xs text-muted-foreground">All time</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.pending}</div>
            <p className="text-xs text-muted-foreground">${stats.pendingAmount.toFixed(2)} pending</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Approved</CardTitle>
            <CheckCircle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.approved}</div>
            <p className="text-xs text-muted-foreground">Successfully processed</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Amount</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">${stats.totalAmount.toFixed(2)}</div>
            <p className="text-xs text-muted-foreground">Refunded amount</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Filter className="h-5 w-5" />
            Filters
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-4">
            <div>
              <Label htmlFor="search">Search</Label>
              <div className="relative">
                <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  id="search"
                  placeholder="Order number, customer..."
                  value={filters.search}
                  onChange={(e) => setFilters(prev => ({ ...prev, search: e.target.value }))}
                  className="pl-8"
                />
              </div>
            </div>
            <div>
              <Label htmlFor="status">Status</Label>
              <Select
                value={filters.status}
                onValueChange={(value) => setFilters(prev => ({ ...prev, status: value }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All statuses</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
                  <SelectItem value="processing">Processing</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                  <SelectItem value="failed">Failed</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="dateFrom">From Date</Label>
              <Input
                id="dateFrom"
                type="date"
                value={filters.dateFrom}
                onChange={(e) => setFilters(prev => ({ ...prev, dateFrom: e.target.value }))}
              />
            </div>
            <div>
              <Label htmlFor="dateTo">To Date</Label>
              <Input
                id="dateTo"
                type="date"
                value={filters.dateTo}
                onChange={(e) => setFilters(prev => ({ ...prev, dateTo: e.target.value }))}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Refunds Table */}
      <Card>
        <CardHeader>
          <CardTitle>Refund Requests</CardTitle>
          <CardDescription>Manage and process refund requests</CardDescription>
        </CardHeader>
        <CardContent>
          {refunds.length === 0 ? (
            <div className="text-center py-8">
              <RefreshCw className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-semibold mb-2">No refunds found</h3>
              <p className="text-muted-foreground">No refund requests match your current filters</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Requested</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {refunds.map((refund) => (
                  <TableRow key={refund.id}>
                    <TableCell>
                      <div>
                        <p className="font-medium">#{refund.orderNumber}</p>
                        <p className="text-sm text-muted-foreground">{refund.orderId.slice(0, 8)}...</p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="font-medium">{refund.customerName}</p>
                        <p className="text-sm text-muted-foreground">{refund.customerEmail}</p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <p className="font-medium">${refund.amount.toFixed(2)}</p>
                    </TableCell>
                    <TableCell>
                      <p className="text-sm max-w-[200px] truncate" title={refund.reason}>
                        {refund.reason}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Badge className={getStatusColor(refund.status)}>
                        <span className="flex items-center gap-1">
                          {getStatusIcon(refund.status)}
                          {refund.status}
                        </span>
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <p className="text-sm">
                        {new Date(refund.requestedAt).toLocaleDateString()}
                      </p>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSelectedRefund(refund)
                            setShowDetailsDialog(true)
                          }}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        {refund.status === "pending" && (
                          <>
                            <Dialog>
                              <DialogTrigger asChild>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="text-green-600 hover:text-green-700"
                                  onClick={() => setProcessForm(prev => ({ ...prev, action: "approve" }))}
                                >
                                  Approve
                                </Button>
                              </DialogTrigger>
                              <DialogContent>
                                <DialogHeader>
                                  <DialogTitle>Approve Refund</DialogTitle>
                                  <DialogDescription>
                                    Approve this refund request for ${refund.amount.toFixed(2)}
                                  </DialogDescription>
                                </DialogHeader>
                                <div className="space-y-4">
                                  <div>
                                    <Label htmlFor="refundMethod">Refund Method</Label>
                                    <Select
                                      value={processForm.refundMethod}
                                      onValueChange={(value) => setProcessForm(prev => ({ ...prev, refundMethod: value }))}
                                    >
                                      <SelectTrigger>
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="original_payment">Original Payment Method</SelectItem>
                                        <SelectItem value="store_credit">Store Credit</SelectItem>
                                        <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                                      </SelectContent>
                                    </Select>
                                  </div>
                                  <div>
                                    <Label htmlFor="notes">Notes (Optional)</Label>
                                    <Textarea
                                      id="notes"
                                      placeholder="Add any notes about this refund..."
                                      value={processForm.notes}
                                      onChange={(e) => setProcessForm(prev => ({ ...prev, notes: e.target.value }))}
                                    />
                                  </div>
                                </div>
                                <DialogFooter>
                                  <DialogClose asChild>
                                    <Button variant="outline">Cancel</Button>
                                  </DialogClose>
                                  <Button
                                    onClick={() => handleProcessRefund(refund.id, "approve")}
                                    disabled={actionLoading === refund.id}
                                    className="bg-green-600 hover:bg-green-700"
                                  >
                                    {actionLoading === refund.id ? (
                                      <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        Processing...
                                      </>
                                    ) : (
                                      "Approve Refund"
                                    )}
                                  </Button>
                                </DialogFooter>
                              </DialogContent>
                            </Dialog>
                            <Dialog>
                              <DialogTrigger asChild>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="text-red-600 hover:text-red-700"
                                  onClick={() => setProcessForm(prev => ({ ...prev, action: "reject" }))}
                                >
                                  Reject
                                </Button>
                              </DialogTrigger>
                              <DialogContent>
                                <DialogHeader>
                                  <DialogTitle>Reject Refund</DialogTitle>
                                  <DialogDescription>
                                    Reject this refund request for ${refund.amount.toFixed(2)}
                                  </DialogDescription>
                                </DialogHeader>
                                <div className="space-y-4">
                                  <div>
                                    <Label htmlFor="rejectNotes">Reason for Rejection</Label>
                                    <Textarea
                                      id="rejectNotes"
                                      placeholder="Explain why this refund is being rejected..."
                                      value={processForm.notes}
                                      onChange={(e) => setProcessForm(prev => ({ ...prev, notes: e.target.value }))}
                                      required
                                    />
                                  </div>
                                </div>
                                <DialogFooter>
                                  <DialogClose asChild>
                                    <Button variant="outline">Cancel</Button>
                                  </DialogClose>
                                  <Button
                                    onClick={() => handleProcessRefund(refund.id, "reject")}
                                    disabled={actionLoading === refund.id || !processForm.notes}
                                    variant="destructive"
                                  >
                                    {actionLoading === refund.id ? (
                                      <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        Processing...
                                      </>
                                    ) : (
                                      "Reject Refund"
                                    )}
                                  </Button>
                                </DialogFooter>
                              </DialogContent>
                            </Dialog>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Refund Details Dialog */}
      <Dialog open={showDetailsDialog} onOpenChange={setShowDetailsDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Refund Details</DialogTitle>
            <DialogDescription>
              Complete information about this refund request
            </DialogDescription>
          </DialogHeader>
          {selectedRefund && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Order Number</Label>
                  <p className="font-medium">#{selectedRefund.orderNumber}</p>
                </div>
                <div>
                  <Label>Amount</Label>
                  <p className="font-medium">${selectedRefund.amount.toFixed(2)}</p>
                </div>
                <div>
                  <Label>Customer</Label>
                  <p className="font-medium">{selectedRefund.customerName}</p>
                  <p className="text-sm text-muted-foreground">{selectedRefund.customerEmail}</p>
                </div>
                <div>
                  <Label>Status</Label>
                  <Badge className={getStatusColor(selectedRefund.status)}>
                    {selectedRefund.status}
                  </Badge>
                </div>
                <div>
                  <Label>Requested At</Label>
                  <p className="text-sm">{new Date(selectedRefund.requestedAt).toLocaleString()}</p>
                </div>
                {selectedRefund.processedAt && (
                  <div>
                    <Label>Processed At</Label>
                    <p className="text-sm">{new Date(selectedRefund.processedAt).toLocaleString()}</p>
                  </div>
                )}
              </div>
              <div>
                <Label>Reason</Label>
                <p className="text-sm bg-muted p-3 rounded">{selectedRefund.reason}</p>
              </div>
              {selectedRefund.notes && (
                <div>
                  <Label>Processing Notes</Label>
                  <p className="text-sm bg-muted p-3 rounded">{selectedRefund.notes}</p>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDetailsDialog(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}