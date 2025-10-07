"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useAuth } from "@/hooks/use-auth"
import { toast } from "@/hooks/use-toast"
import { Send, User, Shield, Store, Clock, DollarSign, Loader2, AlertCircle } from "lucide-react"

interface Dispute {
  id: string
  orderId: string
  productId: string
  customerId: string
  vendorId: string
  title: string
  description: string
  category: "product_quality" | "shipping" | "refund" | "billing" | "other"
  status: "open" | "in_progress" | "resolved" | "closed"
  priority: "low" | "medium" | "high" | "urgent"
  amount: number
  createdAt: Date | string
  updatedAt: Date | string
  resolvedAt?: Date | string
  resolution?: string
  adminNotes?: string
}

interface DisputeMessage {
  id: string
  disputeId: string
  senderId: string
  senderRole: "customer" | "vendor" | "admin"
  message: string
  attachments?: string[]
  createdAt: Date | string
}

interface Product {
  id: string
  name: string
  [key: string]: any
}

interface DisputeDetailsProps {
  disputeId: string
}

export function DisputeDetails({ disputeId }: DisputeDetailsProps) {
  const { user } = useAuth()
  const [newMessage, setNewMessage] = useState("")
  const [newStatus, setNewStatus] = useState("")
  const [resolution, setResolution] = useState("")
  const [dispute, setDispute] = useState<Dispute | null>(null)
  const [messages, setMessages] = useState<DisputeMessage[]>([])
  const [product, setProduct] = useState<Product | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchDisputeData = async () => {
    if (!user?.token) return

    try {
      setLoading(true)
      setError(null)

      // Fetch dispute details
      const disputeResponse = await fetch(`/api/disputes/${disputeId}`, {
        headers: {
          Authorization: `Bearer ${user.token}`,
        },
      })

      if (!disputeResponse.ok) {
        throw new Error("Failed to fetch dispute details")
      }

      const disputeData = await disputeResponse.json()
      setDispute(disputeData)

      // Fetch dispute messages
      const messagesResponse = await fetch(`/api/disputes/${disputeId}/messages`, {
        headers: {
          Authorization: `Bearer ${user.token}`,
        },
      })

      if (messagesResponse.ok) {
        const messagesData = await messagesResponse.json()
        setMessages(messagesData)
      }

      // Fetch product details if dispute has productId
      if (disputeData.productId) {
        const productResponse = await fetch(`/api/products/${disputeData.productId}`, {
          headers: {
            Authorization: `Bearer ${user.token}`,
          },
        })

        if (productResponse.ok) {
          const productData = await productResponse.json()
          setProduct(productData)
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (user?.token) {
      fetchDisputeData()
    }
  }, [disputeId, user?.token])

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] space-y-4">
        <AlertCircle className="h-12 w-12 text-red-500" />
        <div className="text-center">
          <h3 className="text-lg font-semibold">Error loading dispute details</h3>
          <p className="text-gray-600">{error}</p>
          <Button onClick={fetchDisputeData} className="mt-4">
            Try Again
          </Button>
        </div>
      </div>
    );
  }

  if (!dispute || !product) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <p className="text-gray-600">Dispute not found</p>
      </div>
    );
  }

  const handleSendMessage = async () => {
    if (!newMessage.trim() || !user?.token) return;

    try {
      const response = await fetch(`/api/disputes/${disputeId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${user.token}`
        },
        body: JSON.stringify({
          message: newMessage,
          senderRole: user.role
        })
      });

      if (!response.ok) {
        throw new Error('Failed to send message');
      }

      const newMessageData = await response.json();
      setMessages(prev => [...prev, newMessageData]);
      setNewMessage('');
    } catch (error) {
      console.error('Error sending message:', error);
    }
  };

  const handleUpdateStatus = async () => {
    if (!newStatus || !user?.token) return;

    try {
      const response = await fetch(`/api/disputes/${disputeId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${user.token}`
        },
        body: JSON.stringify({
          status: newStatus
        })
      });

      if (!response.ok) {
        throw new Error('Failed to update status');
      }

      const updatedDispute = await response.json();
      setDispute(updatedDispute);
      setNewStatus('');
    } catch (error) {
      console.error('Error updating status:', error);
    }
  };

  const handleResolveDispute = async () => {
    if (!resolution.trim() || !user?.token) return;

    try {
      const response = await fetch(`/api/disputes/${disputeId}/resolve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${user.token}`
        },
        body: JSON.stringify({
          resolution: resolution,
          status: 'resolved'
        })
      });

      if (!response.ok) {
        throw new Error('Failed to resolve dispute');
      }

      const updatedDispute = await response.json();
      setDispute(updatedDispute);
      setResolution('');
    } catch (error) {
      console.error('Error resolving dispute:', error);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "open":
        return "bg-red-100 text-red-800"
      case "in_progress":
        return "bg-yellow-100 text-yellow-800"
      case "resolved":
        return "bg-green-100 text-green-800"
      case "closed":
        return "bg-gray-100 text-gray-800"
      default:
        return "bg-gray-100 text-gray-800"
    }
  }

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case "urgent":
        return "bg-red-500 text-white"
      case "high":
        return "bg-orange-500 text-white"
      case "medium":
        return "bg-yellow-500 text-white"
      case "low":
        return "bg-green-500 text-white"
      default:
        return "bg-gray-500 text-white"
    }
  }

  const getSenderIcon = (role: string) => {
    switch (role) {
      case "admin":
        return <Shield className="h-4 w-4" />
      case "vendor":
        return <Store className="h-4 w-4" />
      case "customer":
        return <User className="h-4 w-4" />
      default:
        return <User className="h-4 w-4" />
    }
  }

  return (
    <div className="space-y-6">
      {/* Dispute Header */}
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <CardTitle className="text-2xl">{dispute.title}</CardTitle>
              <CardDescription>
                Dispute #{dispute.id} • Order #{dispute.orderId}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge className={getPriorityColor(dispute.priority)}>{dispute.priority}</Badge>
              <Badge className={getStatusColor(dispute.status)}>{dispute.status.replace("_", " ")}</Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <h4 className="font-medium mb-2">Product Details</h4>
              <p className="text-sm text-muted-foreground">{product?.name}</p>
              <div className="flex items-center gap-4 mt-2 text-sm text-muted-foreground">
                <div className="flex items-center gap-1">
                  <DollarSign className="h-4 w-4" />${dispute.amount.toFixed(2)}
                </div>
                <div className="flex items-center gap-1">
                  <Clock className="h-4 w-4" />
                  {new Date(dispute.createdAt).toLocaleDateString()}
                </div>
              </div>
            </div>
            <div>
              <h4 className="font-medium mb-2">Description</h4>
              <p className="text-sm text-muted-foreground">{dispute.description}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Messages */}
      <Card>
        <CardHeader>
          <CardTitle>Conversation</CardTitle>
          <CardDescription>Messages between customer, vendor, and admin</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4 mb-6">
            {messages.length === 0 ? (
              <p className="text-muted-foreground text-center py-4">No messages yet.</p>
            ) : (
              messages.map((message) => (
                <div key={message.id} className="flex gap-3">
                  <div className="flex-shrink-0">
                    <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center">
                      {getSenderIcon(message.senderRole)}
                    </div>
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium text-sm capitalize">{message.senderRole}</span>
                      <span className="text-xs text-muted-foreground">{new Date(message.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="text-sm">{message.message}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Add Message */}
          <div className="space-y-4">
            <Textarea
              placeholder="Type your message..."
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              rows={3}
            />
            <Button onClick={handleSendMessage} disabled={!newMessage.trim()}>
              <Send className="h-4 w-4 mr-2" />
              Send Message
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Admin Actions */}
      {user?.role === "admin" && (
        <Card>
          <CardHeader>
            <CardTitle>Admin Actions</CardTitle>
            <CardDescription>Update dispute status or resolve the issue</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-4">
              <Select value={newStatus} onValueChange={setNewStatus}>
                <SelectTrigger className="flex-1">
                  <SelectValue placeholder="Update status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="in_progress">In Progress</SelectItem>
                  <SelectItem value="resolved">Resolved</SelectItem>
                  <SelectItem value="closed">Closed</SelectItem>
                </SelectContent>
              </Select>
              <Button onClick={handleUpdateStatus} disabled={!newStatus}>
                Update Status
              </Button>
            </div>

            {dispute.status !== "resolved" && (
              <div className="space-y-2">
                <Textarea
                  placeholder="Resolution details..."
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  rows={3}
                />
                <Button onClick={handleResolveDispute} disabled={!resolution.trim()}>
                  Resolve Dispute
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
