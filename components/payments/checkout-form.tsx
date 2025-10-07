"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Badge } from "@/components/ui/badge"
import { useAuth } from "@/lib/auth"
import { toast } from "@/hooks/use-toast"
import { CreditCard, Lock, Loader2, ShoppingCart, AlertCircle } from "lucide-react"

interface CheckoutItem {
  id: string
  name: string
  price: number
  quantity: number
  image?: string
}

interface CheckoutFormProps {
  items: CheckoutItem[]
  onSuccess?: (paymentIntentId: string) => void
  onCancel?: () => void
}

interface PaymentMethod {
  id: string
  type: "card" | "bank_account" | "digital_wallet"
  last4?: string
  brand?: string
  expiryMonth?: number
  expiryYear?: number
  isDefault: boolean
}

export function CheckoutForm({ items, onSuccess, onCancel }: CheckoutFormProps) {
  const { user } = useAuth()
  const [loading, setLoading] = useState(false)
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([])
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string>("")
  const [newCardMode, setNewCardMode] = useState(false)
  const [billingAddress, setBillingAddress] = useState({
    name: "",
    email: "",
    address: "",
    city: "",
    state: "",
    zipCode: "",
    country: "US"
  })
  const [cardDetails, setCardDetails] = useState({
    number: "",
    expiry: "",
    cvc: "",
    name: ""
  })

  const subtotal = items.reduce((sum, item) => sum + (item.price * item.quantity), 0)
  const tax = subtotal * 0.08 // 8% tax
  const total = subtotal + tax

  useEffect(() => {
    if (user) {
      fetchPaymentMethods()
      setBillingAddress(prev => ({
        ...prev,
        name: user.name || "",
        email: user.email || ""
      }))
    }
  }, [user])

  const fetchPaymentMethods = async () => {
    if (!user?.token) return

    try {
      const response = await fetch("/api/payments/methods", {
        headers: {
          'Authorization': `Bearer ${user.token}`
        }
      })

      if (response.ok) {
        const methods = await response.json()
        setPaymentMethods(methods)
        const defaultMethod = methods.find((m: PaymentMethod) => m.isDefault)
        if (defaultMethod) {
          setSelectedPaymentMethod(defaultMethod.id)
        }
      }
    } catch (error) {
      console.error("Error fetching payment methods:", error)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.token) return

    setLoading(true)
    try {
      // Create payment intent
      const intentResponse = await fetch("/api/payments/create-intent", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          'Authorization': `Bearer ${user.token}`
        },
        body: JSON.stringify({
          amount: Math.round(total * 100), // Convert to cents
          currency: "usd",
          items: items.map(item => ({
            id: item.id,
            quantity: item.quantity
          })),
          paymentMethodId: newCardMode ? undefined : selectedPaymentMethod,
          billingAddress,
          ...(newCardMode && { cardDetails })
        })
      })

      if (!intentResponse.ok) {
        throw new Error("Failed to create payment intent")
      }

      const { clientSecret, paymentIntentId } = await intentResponse.json()

      // In a real implementation, you would use Stripe Elements here
      // For now, we'll simulate the payment process
      await new Promise(resolve => setTimeout(resolve, 2000))

      // Confirm payment
      const confirmResponse = await fetch("/api/payments/confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          'Authorization': `Bearer ${user.token}`
        },
        body: JSON.stringify({
          paymentIntentId,
          clientSecret
        })
      })

      if (!confirmResponse.ok) {
        throw new Error("Payment confirmation failed")
      }

      toast({
        title: "Payment successful!",
        description: "Your order has been processed successfully."
      })

      onSuccess?.(paymentIntentId)
    } catch (error) {
      console.error("Payment error:", error)
      toast({
        title: "Payment failed",
        description: error instanceof Error ? error.message : "An error occurred during payment",
        variant: "destructive"
      })
    } finally {
      setLoading(false)
    }
  }

  const formatCardNumber = (value: string) => {
    const v = value.replace(/\s+/g, '').replace(/[^0-9]/gi, '')
    const matches = v.match(/\d{4,16}/g)
    const match = matches && matches[0] || ''
    const parts = []
    for (let i = 0, len = match.length; i < len; i += 4) {
      parts.push(match.substring(i, i + 4))
    }
    if (parts.length) {
      return parts.join(' ')
    } else {
      return v
    }
  }

  const formatExpiry = (value: string) => {
    const v = value.replace(/\s+/g, '').replace(/[^0-9]/gi, '')
    if (v.length >= 2) {
      return v.substring(0, 2) + '/' + v.substring(2, 4)
    }
    return v
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Order Summary */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShoppingCart className="h-5 w-5" />
            Order Summary
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {items.map((item) => (
            <div key={item.id} className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {item.image && (
                  <img src={item.image} alt={item.name} className="h-12 w-12 rounded object-cover" />
                )}
                <div>
                  <p className="font-medium">{item.name}</p>
                  <p className="text-sm text-muted-foreground">Qty: {item.quantity}</p>
                </div>
              </div>
              <p className="font-medium">${(item.price * item.quantity).toFixed(2)}</p>
            </div>
          ))}
          
          <Separator />
          
          <div className="space-y-2">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>${subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span>Tax</span>
              <span>${tax.toFixed(2)}</span>
            </div>
            <Separator />
            <div className="flex justify-between font-bold text-lg">
              <span>Total</span>
              <span>${total.toFixed(2)}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Payment Form */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            Payment Details
          </CardTitle>
          <CardDescription>
            <Lock className="inline h-4 w-4 mr-1" />
            Your payment information is secure and encrypted
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Payment Method Selection */}
            <div className="space-y-4">
              <Label>Payment Method</Label>
              
              {paymentMethods.length > 0 && !newCardMode && (
                <div className="space-y-2">
                  {paymentMethods.map((method) => (
                    <div key={method.id} className="flex items-center space-x-2">
                      <input
                        type="radio"
                        id={method.id}
                        name="paymentMethod"
                        value={method.id}
                        checked={selectedPaymentMethod === method.id}
                        onChange={(e) => setSelectedPaymentMethod(e.target.value)}
                        className="h-4 w-4"
                      />
                      <label htmlFor={method.id} className="flex items-center gap-2 cursor-pointer">
                        <CreditCard className="h-4 w-4" />
                        <span>
                          {method.brand?.toUpperCase()} ending in {method.last4}
                        </span>
                        {method.isDefault && <Badge variant="secondary">Default</Badge>}
                      </label>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setNewCardMode(true)}
                    className="w-full"
                  >
                    Use New Card
                  </Button>
                </div>
              )}

              {(paymentMethods.length === 0 || newCardMode) && (
                <div className="space-y-4">
                  {newCardMode && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setNewCardMode(false)}
                      className="mb-4"
                    >
                      Use Saved Card
                    </Button>
                  )}
                  
                  <div className="grid gap-4">
                    <div>
                      <Label htmlFor="cardNumber">Card Number</Label>
                      <Input
                        id="cardNumber"
                        placeholder="1234 5678 9012 3456"
                        value={cardDetails.number}
                        onChange={(e) => setCardDetails(prev => ({
                          ...prev,
                          number: formatCardNumber(e.target.value)
                        }))}
                        maxLength={19}
                        required
                      />
                    </div>
                    
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <Label htmlFor="expiry">Expiry Date</Label>
                        <Input
                          id="expiry"
                          placeholder="MM/YY"
                          value={cardDetails.expiry}
                          onChange={(e) => setCardDetails(prev => ({
                            ...prev,
                            expiry: formatExpiry(e.target.value)
                          }))}
                          maxLength={5}
                          required
                        />
                      </div>
                      <div>
                        <Label htmlFor="cvc">CVC</Label>
                        <Input
                          id="cvc"
                          placeholder="123"
                          value={cardDetails.cvc}
                          onChange={(e) => setCardDetails(prev => ({
                            ...prev,
                            cvc: e.target.value.replace(/\D/g, '')
                          }))}
                          maxLength={4}
                          required
                        />
                      </div>
                    </div>
                    
                    <div>
                      <Label htmlFor="cardName">Cardholder Name</Label>
                      <Input
                        id="cardName"
                        placeholder="John Doe"
                        value={cardDetails.name}
                        onChange={(e) => setCardDetails(prev => ({
                          ...prev,
                          name: e.target.value
                        }))}
                        required
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Billing Address */}
            <div className="space-y-4">
              <Label>Billing Address</Label>
              <div className="grid gap-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="name">Full Name</Label>
                    <Input
                      id="name"
                      value={billingAddress.name}
                      onChange={(e) => setBillingAddress(prev => ({
                        ...prev,
                        name: e.target.value
                      }))}
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      value={billingAddress.email}
                      onChange={(e) => setBillingAddress(prev => ({
                        ...prev,
                        email: e.target.value
                      }))}
                      required
                    />
                  </div>
                </div>
                
                <div>
                  <Label htmlFor="address">Address</Label>
                  <Input
                    id="address"
                    value={billingAddress.address}
                    onChange={(e) => setBillingAddress(prev => ({
                      ...prev,
                      address: e.target.value
                    }))}
                    required
                  />
                </div>
                
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <Label htmlFor="city">City</Label>
                    <Input
                      id="city"
                      value={billingAddress.city}
                      onChange={(e) => setBillingAddress(prev => ({
                        ...prev,
                        city: e.target.value
                      }))}
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="state">State</Label>
                    <Input
                      id="state"
                      value={billingAddress.state}
                      onChange={(e) => setBillingAddress(prev => ({
                        ...prev,
                        state: e.target.value
                      }))}
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="zipCode">ZIP Code</Label>
                    <Input
                      id="zipCode"
                      value={billingAddress.zipCode}
                      onChange={(e) => setBillingAddress(prev => ({
                        ...prev,
                        zipCode: e.target.value
                      }))}
                      required
                    />
                  </div>
                </div>
                
                <div>
                  <Label htmlFor="country">Country</Label>
                  <Select
                    value={billingAddress.country}
                    onValueChange={(value) => setBillingAddress(prev => ({
                      ...prev,
                      country: value
                    }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="US">United States</SelectItem>
                      <SelectItem value="CA">Canada</SelectItem>
                      <SelectItem value="GB">United Kingdom</SelectItem>
                      <SelectItem value="AU">Australia</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-4">
              {onCancel && (
                <Button type="button" variant="outline" onClick={onCancel} className="flex-1">
                  Cancel
                </Button>
              )}
              <Button type="submit" disabled={loading} className="flex-1">
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Processing...
                  </>
                ) : (
                  `Pay $${total.toFixed(2)}`
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}