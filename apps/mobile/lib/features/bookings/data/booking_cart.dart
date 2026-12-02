import 'package:mobile/features/bookings/data/booking_models.dart';

/// Most Services one checkout may hold.
const int kMaxBookingItems = 10;

/// One Service in the booking cart. A Service appears at most once, so its id
/// is the item's key. [slot] is null when the slot the client had chosen was
/// taken or closed and they must choose a new one.
class CartItem {
  const CartItem({
    required this.serviceId,
    required this.serviceName,
    required this.feeCentavos,
    required this.locationId,
    required this.locationName,
    required this.slot,
  });

  final int serviceId;
  final String serviceName;
  final int feeCentavos;
  final int locationId;
  final String locationName;
  final SlotAvailability? slot;

  CartItem withoutSlot() => CartItem(
    serviceId: serviceId,
    serviceName: serviceName,
    feeCentavos: feeCentavos,
    locationId: locationId,
    locationName: locationName,
    slot: null,
  );
}

/// Adds the item, or replaces the cart's item for the same Service.
List<CartItem> upsertCartItem(List<CartItem> cart, CartItem item) {
  final index = cart.indexWhere((entry) => entry.serviceId == item.serviceId);
  if (index == -1) return [...cart, item];
  return [
    for (var position = 0; position < cart.length; position++)
      position == index ? item : cart[position],
  ];
}

List<CartItem> removeCartItem(List<CartItem> cart, int serviceId) {
  return cart.where((item) => item.serviceId != serviceId).toList();
}

/// The item whose slot was refused keeps its place in the cart but needs a new
/// slot.
List<CartItem> clearCartSlot(List<CartItem> cart, int scheduleSlotId) {
  return [
    for (final item in cart)
      item.slot?.id == scheduleSlotId ? item.withoutSlot() : item,
  ];
}

/// The review total: the sum of each Service's fee, as the API computes it.
int cartTotalCentavos(List<CartItem> cart) {
  return cart.fold(0, (sum, item) => sum + item.feeCentavos);
}

/// Every item has a slot, and there is at least one.
bool isCartReady(List<CartItem> cart) {
  return cart.isNotEmpty && cart.every((item) => item.slot != null);
}

bool canAddToCart(List<CartItem> cart) => cart.length < kMaxBookingItems;

/// A Service's checked answers, ready to send.
class CheckedForm {
  const CheckedForm({required this.formTemplateId, required this.answers});

  final int formTemplateId;
  final Map<String, Object?> answers;
}

/// One item of the create request.
class CheckoutItem {
  const CheckoutItem({required this.scheduleSlotId, this.form});

  final int scheduleSlotId;
  final CheckedForm? form;

  Map<String, Object?> toJson() {
    final checked = form;
    return {
      'scheduleSlotId': scheduleSlotId,
      if (checked != null)
        'form': {
          'formTemplateId': checked.formTemplateId,
          'answers': checked.answers,
        },
    };
  }
}

/// What the create request sends, in the order the client added them. [forms]
/// holds the checked answers of each Service that has a questionnaire.
List<CheckoutItem> checkoutItems(
  List<CartItem> cart,
  Map<int, CheckedForm> forms,
) {
  return [
    for (final item in cart)
      if (item.slot != null)
        CheckoutItem(
          scheduleSlotId: item.slot!.id,
          form: forms[item.serviceId],
        ),
  ];
}
