"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { useAuth } from "@/hooks/use-auth"
import type { Product } from "@/lib/types"
import { Check, X, MessageSquare, Clock, Loader2, AlertCircle } from "lucide-react"

export function AdminProductReview() {
  const { user } = useAuth()
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [feedback, setFeedback] = useState("")
  const [isProcessing, setIsProcessing] = useState(false)
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchProducts = async () => {
    try {
      setLoading(true)
      setError(null)

      const response = await fetch('/api/products', {
        headers: {
          'Authorization': `Bearer ${user?.token}`,
          'Content-Type': 'application/json',
        },
      })

      if (!response.ok) {
        throw new Error('Failed to fetch products')
      }

      const data = await response.json()
      setProducts(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch products')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (user?.token) {
      fetchProducts()
    }
  }, [user?.token])

  const pendingProducts = products.filter((product) => product.status === "pending")

  const handleApprove = async (productId: string) => {
    setIsProcessing(true)

    try {
      const response = await fetch(`/api/products/${productId}/approve`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${user?.token}`,
          'Content-Type': 'application/json',
        },
      })

      if (!response.ok) {
        throw new Error('Failed to approve product')
      }

      // Refresh products list
      await fetchProducts()

      // Send notification to vendor
      await fetch('/api/notifications', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${user?.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userId: selectedProduct?.vendorId,
          title: 'Product Approved',
          message: `Your product "${selectedProduct?.name}" has been approved and is now live.`,
          type: 'success',
        }),
      })

      setSelectedProduct(null)
      setFeedback("")
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to approve product')
    } finally {
      setIsProcessing(false)
    }
  }

  const handleReject = async (productId: string) => {
    if (!feedback.trim()) {
      alert("Please provide feedback for rejection")
      return
    }

    setIsProcessing(true)

    try {
      const response = await fetch(`/api/products/${productId}/reject`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${user?.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          feedback: feedback.trim(),
        }),
      })

      if (!response.ok) {
        throw new Error('Failed to reject product')
      }

      // Refresh products list
      await fetchProducts()

      // Send notification to vendor
      await fetch('/api/notifications', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${user?.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userId: selectedProduct?.vendorId,
          title: 'Product Rejected',
          message: `Your product "${selectedProduct?.name}" was rejected. Feedback: ${feedback}`,
          type: 'error',
        }),
      })

      setSelectedProduct(null)
      setFeedback("")
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to reject product')
    } finally {
      setIsProcessing(false)
    }
  }

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(price)
  }

  const formatDate = (date: Date | string) => {
    const dateObj = typeof date === 'string' ? new Date(date) : date
    return new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(dateObj)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-8 w-8 animate-spin" />
        <span className="ml-2">Loading products...</span>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-8 space-y-4">
        <AlertCircle className="h-8 w-8 text-destructive" />
        <p className="text-destructive">{error}</p>
        <Button onClick={fetchProducts} variant="outline">
          Try Again
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5" />
            Pending Product Reviews
          </CardTitle>
          <CardDescription>Review and approve or reject vendor product submissions</CardDescription>
        </CardHeader>
        <CardContent>
          {pendingProducts.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-muted-foreground">No products pending review</p>
            </div>
          ) : (
            <div className="space-y-4">
              {pendingProducts.map((product) => (
                <Card key={product.id} className="border-l-4 border-l-warning">
                  <CardContent className="p-4">
                    <div className="flex gap-4">
                      <img
                        src={product.image || "/placeholder.svg"}
                        alt={product.name}
                        className="w-20 h-20 object-cover rounded-lg"
                      />
                      <div className="flex-1 space-y-2">
                        <div className="flex items-start justify-between">
                          <div>
                            <h3 className="font-semibold text-lg">{product.name}</h3>
                            <p className="text-2xl font-bold text-primary">{formatPrice(product.price)}</p>
                          </div>
                          <Badge variant="default" className="capitalize">
                            {product.status}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">{product.description}</p>
                        <p className="text-xs text-muted-foreground">Submitted: {formatDate(product.createdAt)}</p>
                        <div className="flex gap-2 pt-2">
                          <Button size="sm" onClick={() => setSelectedProduct(product)} disabled={isProcessing}>
                            <MessageSquare className="mr-2 h-4 w-4" />
                            Review
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleApprove(product.id)}
                            disabled={isProcessing}
                            className="text-success border-success hover:bg-success hover:text-success-foreground"
                          >
                            <Check className="mr-2 h-4 w-4" />
                            Quick Approve
                          </Button>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Review Modal */}
      {selectedProduct && (
        <Card className="border-2 border-primary">
          <CardHeader>
            <CardTitle>Review Product: {selectedProduct.name}</CardTitle>
            <CardDescription>Provide feedback and approve or reject this product submission</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid md:grid-cols-2 gap-6">
              <div>
                <img
                  src={selectedProduct.image || "/placeholder.svg"}
                  alt={selectedProduct.name}
                  className="w-full h-64 object-cover rounded-lg"
                />
              </div>
              <div className="space-y-4">
                <div>
                  <h3 className="font-semibold text-lg">{selectedProduct.name}</h3>
                  <p className="text-2xl font-bold text-primary">{formatPrice(selectedProduct.price)}</p>
                </div>
                <div>
                  <Label>Description</Label>
                  <p className="text-sm text-muted-foreground mt-1">{selectedProduct.description}</p>
                </div>
                <div>
                  <Label>Submission Date</Label>
                  <p className="text-sm text-muted-foreground mt-1">{formatDate(selectedProduct.createdAt)}</p>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="feedback">Feedback (required for rejection)</Label>
              <Textarea
                id="feedback"
                placeholder="Provide feedback about this product..."
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                rows={3}
              />
            </div>

            <div className="flex gap-4">
              <Button onClick={() => handleApprove(selectedProduct.id)} disabled={isProcessing} className="flex-1">
                <Check className="mr-2 h-4 w-4" />
                Approve Product
              </Button>
              <Button
                variant="destructive"
                onClick={() => handleReject(selectedProduct.id)}
                disabled={isProcessing}
                className="flex-1"
              >
                <X className="mr-2 h-4 w-4" />
                Reject Product
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setSelectedProduct(null)
                  setFeedback("")
                }}
                disabled={isProcessing}
              >
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
