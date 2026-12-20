import 'package:flutter_riverpod/flutter_riverpod.dart';

enum RegistrationStep {
  registration,
  otp,
  generatingIdentity,
  identityCreated,
  generatingCard,
  cardGenerated,
  selectingHospital,
  enrollmentComplete,
}

class RegistrationState {
  final RegistrationStep step;
  final String firstName;
  final String lastName;
  final String gender;
  final String dateOfBirth;
  final String city;
  final String region;
  final String role;
  final String phone;
  final String email;
  final double progress;

  const RegistrationState({
    this.step = RegistrationStep.registration,
    this.firstName = '',
    this.lastName = '',
    this.gender = '',
    this.dateOfBirth = '',
    this.city = '',
    this.region = '',
    this.role = 'patient',
    this.phone = '',
    this.email = '',
    this.progress = 0,
  });

  RegistrationState copyWith({
    RegistrationStep? step,
    String? firstName,
    String? lastName,
    String? gender,
    String? dateOfBirth,
    String? city,
    String? region,
    String? role,
    String? phone,
    String? email,
    double? progress,
  }) {
    return RegistrationState(
      step: step ?? this.step,
      firstName: firstName ?? this.firstName,
      lastName: lastName ?? this.lastName,
      gender: gender ?? this.gender,
      dateOfBirth: dateOfBirth ?? this.dateOfBirth,
      city: city ?? this.city,
      region: region ?? this.region,
      role: role ?? this.role,
      phone: phone ?? this.phone,
      email: email ?? this.email,
      progress: progress ?? this.progress,
    );
  }
}

class RegistrationNotifier extends Notifier<RegistrationState> {
  @override
  RegistrationState build() => const RegistrationState();

  void setStep(RegistrationStep step) {
    state = state.copyWith(step: step);
  }

  void setRegistrationData({
    String? firstName,
    String? lastName,
    String? gender,
    String? dateOfBirth,
    String? city,
    String? region,
    String? role,
    String? phone,
    String? email,
  }) {
    state = state.copyWith(
      firstName: firstName,
      lastName: lastName,
      gender: gender,
      dateOfBirth: dateOfBirth,
      city: city,
      region: region,
      role: role,
      phone: phone,
      email: email,
    );
  }

  void setProgress(double progress) {
    state = state.copyWith(progress: progress);
  }

  void reset() {
    state = const RegistrationState();
  }
}

final registrationProvider = NotifierProvider<RegistrationNotifier, RegistrationState>(
  RegistrationNotifier.new,
);
