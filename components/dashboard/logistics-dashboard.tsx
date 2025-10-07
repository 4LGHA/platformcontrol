import { useState, useEffect } from "react"
import { EnhancedStatCard } from "./enhanced-stat-card"
import { ActivityFeed } from "./activity-feed"
import { QuickActions } from "./quick-actions"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Truck, Package, MapPin, Clock, Navigation, Camera, Route, AlertTriangle, Loader2 } from "lucide-react"
import { useAuth } from "@/lib/auth"

export function LogisticsDashboard() {
  const { user } = useAuth()
  const [shipments, setShipments] = useState<any[]>([])
  const [partner, setPartner] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchData = async () => {
      if (!user) return

      try {
        setLoading(true)
        setError(null)

        // Fetch shipments assigned to current logistics partner
        const shipmentsResponse = await fetch('/api/shipments', {
          headers: {
            'Authorization': `Bearer ${user.token}`,
          },
        })

        if (!shipmentsResponse.ok) {
          throw new Error('Failed to fetch shipments')
        }

        const shipmentsData = await shipmentsResponse.json()
        setShipments(shipmentsData)

        // Fetch logistics partner profile
        const partnerResponse = await fetch('/api/logistics-partners/profile', {
          headers: {
            'Authorization': `Bearer ${user.token}`,
          },
        })

        if (partnerResponse.ok) {
          const partnerData = await partnerResponse.json()
          setPartner(partnerData)
        }
      } catch (err) {
        console.error('Error fetching logistics data:', err)
        setError(err instanceof Error ? err.message : 'Failed to load data')
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [user])

  const handleRetry = () => {
    setError(null)
    setLoading(true)
    // Re-trigger the useEffect
    window.location.reload()
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4 text-primary" />
          <p className="text-muted-foreground">Loading logistics dashboard...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <AlertTriangle className="h-8 w-8 mx-auto mb-4 text-destructive" />
          <p className="text-destructive mb-4">{error}</p>
          <Button onClick={handleRetry} variant="outline">
            Try Again
          </Button>
        </div>
      </div>
    )
  }

  const assignedShipments = shipments.filter((s) => s.logisticsPartnerId === user?.id)

  const activeDeliveries = assignedShipments.filter((s) =>
    ["pending", "picked_up", "in_transit", "out_for_delivery"].includes(s.status),
  ).length
  const completedToday = assignedShipments.filter(
    (s) =>
      s.status === "delivered" &&
      s.actualDelivery &&
      new Date(s.actualDelivery).toDateString() === new Date().toDateString(),
  ).length
  const avgDeliveryTime = "2.4 hrs" // This would be calculated from actual data
  const successRate = partner?.onTimeRate || 98.5

  const assignedDeliveries = assignedShipments.slice(0, 5).map((shipment) => ({
    id: shipment.id,
    orderId: shipment.orderId,
    customer: shipment.customerName || "Customer Name", // Would come from customer data
    address: `${shipment.destination?.address || 'Unknown Address'}, ${shipment.destination?.city || 'Unknown City'}`,
    status: shipment.status,
    estimatedDelivery: shipment.estimatedDelivery ? new Date(shipment.estimatedDelivery).toLocaleDateString() : 'TBD',
    trackingNumber: shipment.trackingNumber,
  }))

  const getStatusColor = (status: string) => {
    switch (status) {
      case "pending":
        return "bg-warning/20 text-warning border-warning/30"
      case "picked_up":
      case "in_transit":
        return "bg-primary/20 text-primary border-primary/30"
      case "out_for_delivery":
        return "bg-chart-2/20 text-chart-2 border-chart-2/30"
      case "delivered":
        return "bg-success/20 text-success border-success/30"
      case "failed":
      case "returned":
        return "bg-destructive/20 text-destructive border-destructive/30"
      default:
        return "bg-muted/20 text-muted-foreground border-muted/30"
    }
  }

  return (
    <div className="space-y-8">
      {assignedDeliveries.length === 0 ? (
        <Card className="card-gradient border-border/50">
          <CardContent className="text-center py-12">
            <Truck className="h-16 w-16 text-muted-foreground mx-auto mb-4 opacity-50" />
            <h3 className="text-lg font-semibold text-foreground mb-2">No Deliveries Assigned</h3>
            <p className="text-muted-foreground mb-6">You don't have any deliveries assigned at the moment.</p>
            <Button onClick={handleRetry} variant="outline">
              Refresh
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            <EnhancedStatCard
              title="Active Deliveries"
              value={activeDeliveries.toString()}
              description="Currently assigned"
              icon={Truck}
              color="primary"
            />
            <EnhancedStatCard
              title="Completed Today"
              value={completedToday.toString()}
              description="Deliveries completed"
              icon={Package}
              trend={{ value: 15.2, label: "from yesterday", isPositive: true }}
              color="success"
            />
            <EnhancedStatCard
              title="Average Delivery Time"
              value={avgDeliveryTime}
              description="This week"
              icon={Clock}
              trend={{ value: 8.1, label: "improvement", isPositive: true }}
              color="chart-2"
            />
            <EnhancedStatCard
              title="Success Rate"
              value={`${successRate}%`}
              description="On-time deliveries"
              icon={MapPin}
              trend={{ value: 2.1, label: "from last month", isPositive: true }}
              color="chart-3"
            />
          </div>

          <div className="grid gap-8 lg:grid-cols-3">
            {/* Main Content */}
            <div className="lg:col-span-2 space-y-8">
              {/* Assigned Deliveries */}
              <Card className="card-gradient border-border/50">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Truck className="h-5 w-5 text-primary" />
                    Assigned Deliveries
                  </CardTitle>
                  <CardDescription>Your current delivery assignments</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {assignedDeliveries.map((delivery) => (
                      <div
                        key={delivery.id}
                        className="flex items-center justify-between p-4 rounded-lg bg-card/30 border border-border/50 hover:bg-card/50 transition-colors"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center space-x-2">
                            <p className="text-sm font-semibold text-foreground">{delivery.orderId}</p>
                            <Badge className={getStatusColor(delivery.status)} variant="outline">
                              {delivery.status.replace(/[_-]/g, " ")}
                            </Badge>
                          </div>
                          <p className="text-sm text-muted-foreground">{delivery.customer}</p>
                          <p className="text-xs text-muted-foreground">{delivery.address}</p>
                          <div className="flex items-center space-x-4 text-xs text-muted-foreground">
                            <span>Est. delivery: {delivery.estimatedDelivery}</span>
                            <span>•</span>
                            <span>Tracking: {delivery.trackingNumber}</span>
                          </div>
                        </div>
                        <div className="flex items-center space-x-2">
                          <Button variant="outline" size="sm" className="hover:bg-primary/10 bg-transparent">
                            <Navigation className="h-4 w-4 mr-1" />
                            Navigate
                          </Button>
                          <Button variant="outline" size="sm" className="hover:bg-success/10 bg-transparent">
                            <Camera className="h-4 w-4 mr-1" />
                            Photo
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Delivery Map */}
              <Card className="card-gradient border-border/50">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Route className="h-5 w-5 text-chart-2" />
                    Delivery Routes
                  </CardTitle>
                  <CardDescription>Optimized routes for today's deliveries</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-[300px] flex items-center justify-center bg-gradient-to-br from-chart-2/5 to-primary/5 rounded-lg border border-border/50">
                    <div className="text-center">
                      <MapPin className="h-16 w-16 text-chart-2 mx-auto mb-4 opacity-50" />
                      <p className="text-lg font-semibold text-foreground mb-2">Route Optimization</p>
                      <p className="text-sm text-muted-foreground">Interactive delivery map will be displayed here</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Sidebar */}
            <div className="space-y-8">
              <QuickActions userRole="logistics" />
              <ActivityFeed />
            </div>
          </div>

          <Card className="card-gradient border-border/50">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Truck className="h-5 w-5 text-primary" />
                Delivery Management
              </CardTitle>
              <CardDescription>Update delivery status and manage routes efficiently</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <Button className="h-auto p-4 justify-start bg-primary hover:bg-primary/90 glow-primary">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-primary-foreground/20 rounded-lg flex items-center justify-center">
                      <Package className="h-5 w-5 text-primary-foreground" />
                    </div>
                    <div className="text-left">
                      <div className="font-semibold text-primary-foreground">Update Status</div>
                      <div className="text-sm text-primary-foreground/80">Track progress</div>
                    </div>
                  </div>
                </Button>

                <Button className="h-auto p-4 justify-start bg-success hover:bg-success/90">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-success-foreground/20 rounded-lg flex items-center justify-center">
                      <Camera className="h-5 w-5 text-success-foreground" />
                    </div>
                    <div className="text-left">
                      <div className="font-semibold text-success-foreground">Upload Proof</div>
                      <div className="text-sm text-success-foreground/80">Delivery photos</div>
                    </div>
                  </div>
                </Button>

                <Button className="h-auto p-4 justify-start bg-chart-2 hover:bg-chart-2/90">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-white/20 rounded-lg flex items-center justify-center">
                      <Navigation className="h-5 w-5 text-white" />
                    </div>
                    <div className="text-left">
                      <div className="font-semibold text-white">Contact Customer</div>
                      <div className="text-sm text-white/80">Communication</div>
                    </div>
                  </div>
                </Button>

                <Button className="h-auto p-4 justify-start bg-warning hover:bg-warning/90">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-warning-foreground/20 rounded-lg flex items-center justify-center">
                      <AlertTriangle className="h-5 w-5 text-warning-foreground" />
                    </div>
                    <div className="text-left">
                      <div className="font-semibold text-warning-foreground">Report Issue</div>
                      <div className="text-sm text-warning-foreground/80">Handle problems</div>
                    </div>
                  </div>
                </Button>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
