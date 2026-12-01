import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_cart.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';

SlotAvailability slot(int id) => SlotAvailability(
  id: id,
  startsAt: DateTime.utc(2026, 12, 2, 0),
  endsAt: DateTime.utc(2026, 12, 2, 2),
  remainingCapacity: 3,
  isAvailable: true,
);

CartItem item(int serviceId, {int? slotId, int fee = 50000}) => CartItem(
  serviceId: serviceId,
  serviceName: 'Service $serviceId',
  feeCentavos: fee,
  locationId: 1,
  locationName: 'Manila',
  slot: slotId == null ? null : slot(slotId),
);

void main() {
  test('a Service is in the cart once: adding it again replaces it', () {
    final cart = upsertCartItem([item(1, slotId: 10)], item(1, slotId: 11));
    expect(cart.length, 1);
    expect(cart.single.slot?.id, 11);
  });

  test('adding another Service keeps the order', () {
    final cart = upsertCartItem([item(1, slotId: 10)], item(2, slotId: 20));
    expect(cart.map((entry) => entry.serviceId), [1, 2]);
  });

  test('removeCartItem', () {
    final cart = removeCartItem([item(1), item(2)], 1);
    expect(cart.map((entry) => entry.serviceId), [2]);
  });

  test('a refused slot is cleared but the Service stays', () {
    final cart = clearCartSlot([item(1, slotId: 10), item(2, slotId: 20)], 20);
    expect(cart.length, 2);
    expect(cart[0].slot?.id, 10);
    expect(cart[1].slot, isNull);
    expect(cart[1].serviceName, 'Service 2');
  });

  test('the total is the sum of the fees', () {
    expect(
      cartTotalCentavos([item(1, fee: 50000), item(2, fee: 25050)]),
      75050,
    );
    expect(cartTotalCentavos([]), 0);
  });

  test('a cart is ready when it has items and every one has a slot', () {
    expect(isCartReady([]), isFalse);
    expect(isCartReady([item(1, slotId: 10), item(2)]), isFalse);
    expect(isCartReady([item(1, slotId: 10), item(2, slotId: 20)]), isTrue);
  });

  test('a checkout holds at most $kMaxBookingItems Services', () {
    final full = [for (var i = 1; i <= kMaxBookingItems; i++) item(i)];
    expect(canAddToCart(full), isFalse);
    expect(canAddToCart(full.sublist(1)), isTrue);
  });

  test('checkout items follow the cart order and carry the answers', () {
    final items = checkoutItems(
      [item(1, slotId: 10), item(2, slotId: 20), item(3)],
      {
        2: const CheckedForm(formTemplateId: 7, answers: {'5': 'hello'}),
      },
    );
    expect(items.map((entry) => entry.toJson()), [
      {'scheduleSlotId': 10},
      {
        'scheduleSlotId': 20,
        'form': {
          'formTemplateId': 7,
          'answers': {'5': 'hello'},
        },
      },
    ]);
  });
}
