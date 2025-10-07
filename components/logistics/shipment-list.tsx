"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useAuth } from "@/lib/auth"
import { Search, Package, Truck, Clock, MapPin, Loader2, AlertCircle } from "lucide-react"
import Link from "next/link"

export function ShipmentList() {
  const { user } = useAuth()
  const [searchTerm, setSearchTerm] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [priorityFilter, setPriorityFilter] = useState("all")
  const [shipments, setShipments] = useState([])
  const [products, setProducts] = useState([])
  const [logisticsPartners, setLogisticsPartners] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchShipmentData = async () => {
    try {
      setLoading(true)
      setError(null)

      const token = localStorage.getItem('token')
      if (!token) {
        throw new Error('No authentication token found')
      }

      // Fetch shipments, products, and logistics partners
      const [shipmentsRes, productsRes, partnersRes] = await Promise.all([
        fetch('/api/shipments', {
          headers: { 'Authorization': `Bearer ${token}` }
        }),
        fetch('/api/products', {
          headers: { 'Authorization': `Bearer ${token}` }
        }),
        fetch('/api/logistics-partners', {
          headers: { 'Authorization': `Bearer ${token}` }
        })
      ])

      if (!shipmentsRes.ok || !productsRes.ok || !partnersRes.ok) {
        throw new Error('Failed to fetch data')
      }

      const [shipmentsData, productsData, partnersData] = await Promise.all([
        shipmentsRes.json(),
        productsRes.json(),
        partnersRes.json()
      ])

      setShipments(shipmentsData)
      setProducts(productsData)
      setLogisticsPartners(partnersData)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchShipmentData()
  }, [])

  // Filter shipments based on user role
  let filteredByRole = shipments
  if (user?.role === "vendor") {
    filteredByRole = shipments.filter((s: any) => s.vendorId === user.id)
  } else if (user?.role === "logistics") {
    filteredByRole = shipments.filter((s: any) => s.logisticsPartnerId === user.id)
  }

  // Apply filters
  const filteredShipments = filteredByRole.filter((shipment: any) => {
    const matchesSearch =
      shipment.trackingNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      shipment.orderId.toLowerCase().includes(searchTerm.toLowerCase())
    const matchesStatus = statusFilter === "all" || shipment.status === statusFilter
    const matchesPriority = priorityFilter === "all" || shipment.priority === priorityFilter

    return matchesSearch && matchesStatus && matchesPriority
  })

  const getStatusColor = (status: string) => {
    switch (status) {
      case "pending":
        return "bg-gray-100 text-gray-800"
      case "picked_up":
        return "bg-blue-100 text-blue-800"
      case "in_transit":
        return "bg-yellow-100 text-yellow-800"
      case "out_for_delivery":
        return "bg-orange-100 text-orange-800"
      case "delivered":
        return "bg-green-100 text-green-800"
      case "failed":
        return "bg-red-100 text-red-800"
      case "returned":
        return "bg-purple-100 text-purple-800"
      default:
        return "bg-gray-100 text-gray-800"
    }
  }

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case "overnight":
        return "bg-red-500 text-white"
      case "express":
        return "bg-orange-500 text-white"
      case "standard":
        return "bg-green-500 text-white"
      default:
        return "bg-gray-500 text-white"
    }
  }

  const getProductName = (productId: string) => {
    const product = products.find((p: any) => p.id === productId)
    return product?.name || "Unknown Product"
  }

  const getLogisticsPartner = (partnerId: string) => {
    const partner = logisticsPartners.find((p: any) => p.id === partnerId)
    return partner?.company || "Unknown Partner"
  }

  return (
    <div className="space-y-6">
      {/* Loading State */}
      {loading && (
        <Card>
          <CardContent className="text-center py-8">
            <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4" />
            <p className="text-muted-foreground">Loading shipments...</p>
          </CardContent>
        </Card>
      )}

      {/* Error State */}
      {error && (
        <Card>
          <CardContent className="text-center py-8">
            <AlertCircle className="h-8 w-8 text-red-500 mx-auto mb-4" />
            <p className="text-red-600 mb-4">{error}</p>
            <Button onClick={fetchShipmentData} variant="outline">
              Try Again
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Main Content */}
      {!loading && !error && (
        <>
          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
              <Input
                placeholder="Search by tracking number or order ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="picked_up">Picked Up</SelectItem>
            <SelectItem value="in_transit">In Transit</SelectItem>
            <SelectItem value="out_for_delivery">Out for Delivery</SelectItem>
            <SelectItem value="delivered">Delivered</SelectItem>
            <SelectItem value="failed">Failed</SelectItem>
            <SelectItem value="returned">Returned</SelectItem>
          </SelectContent>
        </Select>
        <Select value={priorityFilter} onValueChange={setPriorityFilter}>
          <SelectTrigger className="w-full sm:w-[180px]">
            <SelectValue placeholder="Filter by priority" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Priorities</SelectItem>
            <SelectItem value="overnight">Overnight</SelectItem>
            <SelectItem value="express">Express</SelectItem>
            <SelectItem value="standard">Standard</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Shipment Cards */}
      <div className="space-y-4">
        {filteredShipments.length === 0 ? (
          <Card>
            <CardContent className="text-center py-8">
              <p className="text-muted-foreground">No shipments found matching your criteria.</p>
            </CardContent>
          </Card>
        ) : (
          filteredShipments.map((shipment) => (
            <Card key={shipment.id} className="hover:shadow-md transition-shadow">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <CardTitle className="text-lg flex items-center gap-2">
                      <Package className="h-5 w-5" />
                      {shipment.trackingNumber}
                    </CardTitle>
                    <CardDescription>
                      Order #{shipment.orderId} • {getProductName(shipment.productId)}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge className={getPriorityColor(shipment.priority)}>{shipment.priority}</Badge>
                    <Badge className={getStatusColor(shipment.status)}>{shipment.status.replace("_", " ")}</Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm">
                      <Truck className="h-4 w-4 text-muted-foreground" />
                      <span>{getLogisticsPartner(shipment.logisticsPartnerId)}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      <MapPin className="h-4 w-4 text-muted-foreground" />
                      <span>
                        {shipment.origin.city}, {shipment.origin.state} → {shipment.destination.city},{" "}
                        {shipment.destination.state}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm">
                      <Clock className="h-4 w-4 text-muted-foreground" />
                      <span>
                        Est. Delivery: {new Date(shipment.estimatedDelivery).toLocaleDateString()}
                        {shipment.actualDelivery && (
                          <span className="text-green-600 ml-2">
                            (Delivered: {new Date(shipment.actualDelivery).toLocaleDateString()})
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="text-sm text-muted-foreground">
                      Weight: {shipment.weight}kg • Cost: ${shipment.cost.toFixed(2)}
                    </div>
                  </div>
                </div>
                <div className="flex justify-end mt-4">
                  <Link href={`/logistics/${shipment.id}`}>
                    <Button variant="outline" size="sm">
                      Track Shipment
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
        </>
      )}
    </div>
  )
}
