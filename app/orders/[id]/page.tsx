"use client"

import { useState, useEffect } from "react"
import { ProtectedRoute } from "@/components/auth/protected-route"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Button } from "@/components/ui/button"
import { Package, User, Loader2 } from "lucide-react"
import { useAuth } from "@/lib/auth"
import { notFound } from "next/navigation"

export default function OrderDetailsPage({ params }: { params: { id: string } }) {
  const [order, setOrder] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const { user } = useAuth()

  useEffect(() => {
    const fetchOrder = async () => {
      try {
        setLoading(true)
        setError(null)
        
        const response = await fetch(`/api/orders/${params.id}`, {
          headers: {
            'Authorization': `Bearer ${user?.id}`,
          },
        })
        
        if (response.status === 404) {
          notFound()
        }
        
        if (!response.ok) {
          throw new Error(`Failed to fetch order: ${response.status}`)
        }
        
        const data = await response.json()
        setOrder(data.order)
      } catch (err) {
        console.error('Error fetching order:', err)
        setError(err instanceof Error ? err.message : 'Failed to fetch order')
      } finally {
        setLoading(false)
      }
    }

    if (user && params.id) {
      fetchOrder()
    }
  }, [user, params.id])

  if (loading) {
    return (
      <ProtectedRoute allowedRoles={["admin", "vendor", "finance", "logistics"]}>
        <div className="container mx-auto py-6">
          <div className="flex items-center justify-center min-h-[400px]">
            <div className="text-center">
              <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4" />
              <p>Loading order details...</p>
            </div>
          </div>
        </div>
      </ProtectedRoute>
    )
  }

  if (error) {
    return (
      <ProtectedRoute allowedRoles={["admin", "vendor", "finance", "logistics"]}>
        <div className="container mx-auto py-6">
          <div className="flex items-center justify-center min-h-[400px]">
            <div className="text-center">
              <p className="text-red-600 mb-4">{error}</p>
              <Button 
                variant="outline" 
                onClick={() => window.location.reload()}
              >
                Retry
              </Button>
            </div>
          </div>
        </div>
      </ProtectedRoute>
    )
  }

  if (!order) {
    notFound()
  }

  return (
    <ProtectedRoute allowedRoles={["admin", "vendor", "finance", "logistics"]}>
      <div className="container mx-auto py-6">
        <div className="mb-6">
          <h1 className="text-3xl font-bold">Order {order.orderNumber}</h1>
          <p className="text-muted-foreground">Order details and fulfillment tracking</p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* Order Summary */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Package className="h-5 w-5" />
                Order Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex justify-between">
                <span>Status:</span>
                <Badge>{order.status}</Badge>
              </div>
              <div className="flex justify-between">
                <span>Payment:</span>
                <Badge variant={order.paymentStatus === "paid" ? "default" : "secondary"}>{order.paymentStatus}</Badge>
              </div>
              <div className="flex justify-between">
                <span>Order Date:</span>
                <span>{order.createdAt.toLocaleDateString()}</span>
              </div>
              <div className="flex justify-between">
                <span>Total Amount:</span>
                <span className="font-semibold">${order.total.toFixed(2)}</span>
              </div>
              {order.trackingNumber && (
                <div className="flex justify-between">
                  <span>Tracking:</span>
                  <span className="font-mono">{order.trackingNumber}</span>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Customer Information */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <User className="h-5 w-5" />
                Customer Information
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="font-semibold">{order.customer?.name || "Unknown Customer"}</p>
                <p className="text-sm text-muted-foreground">{order.customer?.email || "No email"}</p>
                {order.customer?.phone && <p className="text-sm text-muted-foreground">{order.customer.phone}</p>}
              </div>
              <div>
                <p className="text-sm font-medium mb-1">Shipping Address:</p>
                <p className="text-sm text-muted-foreground">
                  {order.shippingAddress?.name || "No name"}
                  <br />
                  {order.shippingAddress?.street || "No street"}
                  <br />
                  {order.shippingAddress?.city || "No city"}, {order.shippingAddress?.state || "No state"} {order.shippingAddress?.zipCode || "No zip"}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Order Items */}
          <Card className="md:col-span-2">
            <CardHeader>
              <CardTitle>Order Items</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {order.items?.map((item: any) => (
                  <div key={item.id} className="flex justify-between items-center p-4 border rounded-lg">
                    <div className="flex-1">
                      <h4 className="font-semibold">{item.product?.name || "Unknown Product"}</h4>
                      <p className="text-sm text-muted-foreground">
                        Quantity: {item.quantity} × ${item.unitPrice?.toFixed(2) || '0.00'}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Commission: ${item.commissionAmount?.toFixed(2) || '0.00'} | Vendor Earnings: $
                        {item.vendorEarnings?.toFixed(2) || '0.00'}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold">${item.totalPrice?.toFixed(2) || '0.00'}</p>
                    </div>
                  </div>
                )) || <p className="text-muted-foreground">No items found</p>}
              </div>

              <Separator className="my-4" />

              <div className="space-y-2">
                <div className="flex justify-between">
                  <span>Subtotal:</span>
                  <span>${order.subtotal?.toFixed(2) || '0.00'}</span>
                </div>
                <div className="flex justify-between">
                  <span>Tax:</span>
                  <span>${order.tax?.toFixed(2) || order.taxAmount?.toFixed(2) || '0.00'}</span>
                </div>
                <div className="flex justify-between">
                  <span>Shipping:</span>
                  <span>${order.shippingCost?.toFixed(2) || order.shippingAmount?.toFixed(2) || '0.00'}</span>
                </div>
                <div className="flex justify-between">
                  <span>Platform Fee:</span>
                  <span>${order.platformFee?.toFixed(2) || '0.00'}</span>
                </div>
                <Separator />
                <div className="flex justify-between font-semibold text-lg">
                  <span>Total:</span>
                  <span>${order.total?.toFixed(2) || '0.00'}</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </ProtectedRoute>
  )
}
